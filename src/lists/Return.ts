import { list } from '@keystone-6/core';
import { text, timestamp, relationship, select, decimal } from '@keystone-6/core/fields';
import { trackingFields } from '../utils/commonFields';
import { operationAccess } from '../access';
import { withAudit } from '../hooks/audit';
import { mergeHooks } from '../utils/hooks';
import { generateDocNumber } from '../services/numbering';
import { moveCylinder } from '../services/movement';

/**
 * Return & Verification — Outlet → Warehouse.
 * Each item is verified by weight: gas-balance = 0 → ACCEPTED (status AVAILABLE),
 * gas-balance > 0 → REJECTED (returned to outlet, stays AT_OUTLET).
 */
export const Return = list({
  access: operationAccess('op_return'),
  ui: {
    labelField: 'returnNumber',
    listView: { initialColumns: ['returnNumber', 'returnDate', 'outlet', 'warehouse'] },
  },
  fields: {
    returnNumber: text({
      isIndexed: 'unique',
      ui: { createView: { fieldMode: 'hidden' }, itemView: { fieldMode: 'read' } },
    }),
    returnDate: timestamp({ defaultValue: { kind: 'now' }, validation: { isRequired: true } }),
    outlet: relationship({ ref: 'Outlet', many: false }),
    warehouse: relationship({ ref: 'Warehouse', many: false }),
    items: relationship({ ref: 'ReturnItem.return', many: true }),
    ...trackingFields,
  },
  hooks: mergeHooks(
    {
      resolveInput: async ({ operation, resolvedData, context }: any) => {
        if (operation === 'create' && !resolvedData.returnNumber) {
          resolvedData.returnNumber = await generateDocNumber(context, 'Return', 'returnNumber');
        }
        return resolvedData;
      },
    },
    withAudit('Return')
  ),
});

export const ReturnItem = list({
  access: operationAccess('op_return'),
  ui: { labelField: 'rfidNumber', listView: { initialColumns: ['rfidNumber', 'return', 'verifiedWeight', 'result'] } },
  fields: {
    return: relationship({ ref: 'Return.items', many: false }),
    cylinder: relationship({ ref: 'Cylinder', many: false }),
    rfidNumber: text({ label: 'RFID Number' }),
    verifiedWeight: decimal({ precision: 6, scale: 2, label: 'Verified Weight (kg)' }),
    result: select({
      type: 'enum',
      options: [
        { value: 'ACCEPTED', label: 'Accepted' },
        { value: 'REJECTED', label: 'Rejected' },
      ],
      ui: { itemView: { fieldMode: 'read' } },
    }),
    remainingGas: decimal({ precision: 6, scale: 2, ui: { itemView: { fieldMode: 'read' } } }),
    ...trackingFields,
  },
  hooks: {
    afterOperation: async ({ operation, item, context }) => {
      if (operation !== 'create' || !item) return;
      const sudo = context.sudo();

      // Fetch the item with its relations via the GraphQL query layer. This is
      // robust against raw-FK quirks — notably `returnId` maps to DB column
      // "return", a reserved SQL word that doesn't reliably surface on the raw item.
      const full: any = await sudo.query.ReturnItem.findOne({
        where: { id: String(item.id) },
        query:
          'verifiedWeight rfidNumber cylinder { id tareWeight } return { warehouse { id name } outlet { id name } }',
      });
      if (!full?.cylinder?.id) return;

      const tare = Number(full.cylinder.tareWeight ?? 0);
      const verified = Number(full.verifiedWeight ?? tare);
      const remainingGas = Math.max(0, +(verified - tare).toFixed(2));
      const accepted = remainingGas <= 0;
      const wh = full.return?.warehouse;
      const outlet = full.return?.outlet;

      // persist computed verification result
      await sudo.db.ReturnItem.updateOne({
        where: { id: String(item.id) },
        data: { result: accepted ? 'ACCEPTED' : 'REJECTED', remainingGas: remainingGas.toFixed(2) },
      });

      // update cylinder current weight
      await sudo.db.Cylinder.updateOne({
        where: { id: full.cylinder.id },
        data: { currentWeight: verified.toFixed(2) },
      });

      if (accepted) {
        // Accepted (gas = 0) → returned to warehouse, RFID released → AVAILABLE
        await moveCylinder(context, {
          cylinderId: full.cylinder.id,
          rfidNumber: full.rfidNumber ?? '',
          newStatus: 'AVAILABLE',
          toLocation: wh?.name ?? 'Warehouse',
          fromLocation: outlet?.name ?? 'Outlet',
          movementType: 'RETURN',
          warehouseId: wh?.id ?? null,
          outletId: null,
        });
      } else {
        // Rejected (gas > 0) → stays at outlet for continued use
        await moveCylinder(context, {
          cylinderId: full.cylinder.id,
          rfidNumber: full.rfidNumber ?? '',
          newStatus: 'AT_OUTLET',
          toLocation: outlet?.name ?? 'Outlet',
          fromLocation: outlet?.name ?? 'Outlet',
          movementType: 'RETURN',
          outletId: outlet?.id ?? null,
        });
      }
    },
  },
});
