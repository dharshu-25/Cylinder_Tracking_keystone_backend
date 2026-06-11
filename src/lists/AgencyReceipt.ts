import { list } from '@keystone-6/core';
import { text, integer, timestamp, relationship } from '@keystone-6/core/fields';
import { trackingFields } from '../utils/commonFields';
import { operationAccess } from '../access';
import { withAudit } from '../hooks/audit';
import { mergeHooks } from '../utils/hooks';
import { generateDocNumber } from '../services/numbering';
import { moveCylinder } from '../services/movement';

/**
 * Agency Receipt — Agency → Warehouse.
 * Header carries vehicle/driver; line items carry the cylinders received.
 */
export const AgencyReceipt = list({
  access: operationAccess('op_agency_receipt'),
  ui: {
    labelField: 'receiptNumber',
    listView: { initialColumns: ['receiptNumber', 'receiptDate', 'agency', 'warehouse', 'quantity'] },
  },
  fields: {
    receiptNumber: text({
      isIndexed: 'unique',
      ui: { createView: { fieldMode: 'hidden' }, itemView: { fieldMode: 'read' } },
    }),
    receiptDate: timestamp({ defaultValue: { kind: 'now' }, validation: { isRequired: true } }),
    agency: relationship({ ref: 'PartnerAgency.receipts', many: false }),
    warehouse: relationship({ ref: 'Warehouse', many: false }),
    vehicleNumber: text(),
    driverName: text(),
    quantity: integer({ defaultValue: 0, label: 'Quantity (auto)' }),
    items: relationship({ ref: 'AgencyReceiptItem.receipt', many: true }),
    ...trackingFields,
  },
  hooks: mergeHooks(
    {
      resolveInput: async ({ operation, resolvedData, context }: any) => {
        if (operation === 'create' && !resolvedData.receiptNumber) {
          resolvedData.receiptNumber = await generateDocNumber(context, 'AgencyReceipt', 'receiptNumber');
        }
        return resolvedData;
      },
    },
    withAudit('AgencyReceipt')
  ),
});

/**
 * Agency Receipt Item.
 * On create: move the cylinder into the receiving warehouse and write a
 * AGENCY_RECEIPT movement-ledger entry (business rules §Agency Receipt).
 */
export const AgencyReceiptItem = list({
  access: operationAccess('op_agency_receipt'),
  ui: {
    labelField: 'rfidNumber',
    isHidden: false,
    listView: { initialColumns: ['rfidNumber', 'receipt', 'weight', 'purchaseCost'] },
  },
  fields: {
    receipt: relationship({ ref: 'AgencyReceipt.items', many: false }),
    cylinder: relationship({ ref: 'Cylinder', many: false }),
    rfidNumber: text({ label: 'RFID Number' }),
    weight: text({ label: 'Weight (kg)' }),
    purchaseCost: text({ label: 'Purchase Cost' }),
    ...trackingFields,
  },
  hooks: {
    afterOperation: async ({ operation, item, context }) => {
      if (operation !== 'create' || !item) return;
      const sudo = context.sudo();

      // Resolve relations via the query layer (robust against raw-FK quirks).
      const full: any = await sudo.query.AgencyReceiptItem.findOne({
        where: { id: String(item.id) },
        query:
          'rfidNumber weight purchaseCost cylinder { id } receipt { id warehouse { id name } agency { id brand { id } } }',
      });
      if (!full?.cylinder?.id || !full?.receipt?.id) return;

      // ---- RFID REUSE ----
      // A receipt (re)registers the cylinder to THIS receipt's brand + agency.
      // So once an RFID is Available again it can be received under a *different*
      // brand/agency — the tag is not permanently bound to its first brand.
      // (Tare weight is set on the cylinder by the client at receipt time.)
      const agency = full.receipt.agency;
      const brandId = agency?.brand?.id ?? null;
      const reassign: Record<string, any> = {};
      if (brandId) reassign.brand = { connect: { id: brandId } };
      if (agency?.id) reassign.agency = { connect: { id: agency.id } };
      if (full.weight) reassign.currentWeight = full.weight;
      if (full.purchaseCost) reassign.purchaseCost = full.purchaseCost;
      if (Object.keys(reassign).length) {
        await sudo.db.Cylinder.updateOne({ where: { id: full.cylinder.id }, data: reassign });
      }

      const wh = full.receipt.warehouse;
      await moveCylinder(context, {
        cylinderId: full.cylinder.id,
        rfidNumber: full.rfidNumber ?? '',
        newStatus: 'ASSIGNED',
        toLocation: wh?.name ?? 'Warehouse',
        fromLocation: 'Agency',
        movementType: 'AGENCY_RECEIPT',
        warehouseId: wh?.id ?? null,
        outletId: null,
      });

      // keep header quantity in sync
      const count = await sudo.db.AgencyReceiptItem.count({
        where: { receipt: { id: { equals: full.receipt.id } } } as any,
      });
      await sudo.db.AgencyReceipt.updateOne({
        where: { id: full.receipt.id },
        data: { quantity: count },
      });
    },
  },
});
