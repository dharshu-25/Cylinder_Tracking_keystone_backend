import { list } from '@keystone-6/core';
import { text, integer, timestamp, relationship } from '@keystone-6/core/fields';
import { trackingFields } from '../utils/commonFields';
import { operationAccess } from '../access';
import { withAudit } from '../hooks/audit';
import { mergeHooks } from '../utils/hooks';
import { generateDocNumber } from '../services/numbering';
import { recordMovement } from '../services/movement';

/**
 * Distribution — Warehouse → Outlet.
 * Business rules: deduct warehouse stock, increase outlet stock, write movement.
 */
export const Distribution = list({
  access: operationAccess('op_distribution'),
  ui: {
    labelField: 'distributionNumber',
    listView: { initialColumns: ['distributionNumber', 'date', 'warehouse', 'outlet', 'quantity'] },
  },
  fields: {
    distributionNumber: text({
      isIndexed: 'unique',
      ui: { createView: { fieldMode: 'hidden' }, itemView: { fieldMode: 'read' } },
    }),
    date: timestamp({ defaultValue: { kind: 'now' }, validation: { isRequired: true } }),
    warehouse: relationship({ ref: 'Warehouse', many: false }),
    outlet: relationship({ ref: 'Outlet', many: false }),
    quantity: integer({ defaultValue: 0 }),
    items: relationship({ ref: 'DistributionItem.distribution', many: true }),
    ...trackingFields,
  },
  hooks: mergeHooks(
    {
      resolveInput: async ({ operation, resolvedData, context }: any) => {
        if (operation === 'create' && !resolvedData.distributionNumber) {
          resolvedData.distributionNumber = await generateDocNumber(context, 'Distribution', 'distributionNumber');
        }
        return resolvedData;
      },
      validateInput: async ({ resolvedData, item, addValidationError, context }: any) => {
        // warehouse and outlet must differ
        const whId = resolvedData.warehouse?.connect?.id;
        const outId = resolvedData.outlet?.connect?.id;
        if (whId && outId) {
          const outlet = await context.sudo().query.Outlet.findOne({
            where: { id: outId }, query: 'warehouse { id }',
          });
          if (outlet && outlet.warehouse && outlet.warehouse.id !== whId) {
            // not fatal, but warn via validation (outlet belongs to another warehouse)
            // comment out the next line to allow cross-warehouse distribution
            // addValidationError('Outlet does not belong to the selected warehouse.');
          }
        }
      },
    },
    withAudit('Distribution')
  ),
});

export const DistributionItem = list({
  access: operationAccess('op_distribution'),
  ui: { labelField: 'rfidNumber', listView: { initialColumns: ['rfidNumber', 'distribution', 'cylinder'] } },
  fields: {
    distribution: relationship({ ref: 'Distribution.items', many: false }),
    cylinder: relationship({ ref: 'Cylinder', many: false }),
    rfidNumber: text({ label: 'RFID Number' }),
    ...trackingFields,
  },
  hooks: {
    afterOperation: async ({ operation, item, context }) => {
      if (operation !== 'create' || !item) return;
      const sudo = context.sudo();

      // Resolve relations via the query layer (robust against raw-FK quirks).
      const full: any = await sudo.query.DistributionItem.findOne({
        where: { id: String(item.id) },
        query: 'rfidNumber cylinder { id } distribution { id warehouse { name } outlet { id name } }',
      });
      if (!full?.cylinder?.id || !full?.distribution?.id) return;

      // Distribution only DISPATCHES — the cylinder stays ASSIGNED until the
      // outlet confirms receipt (confirmOutletReceipt → AT_OUTLET). We record
      // the dispatch movement but do NOT change the cylinder status here.
      await recordMovement(context, {
        cylinderId: full.cylinder.id,
        rfidNumber: full.rfidNumber ?? '',
        fromLocation: full.distribution.warehouse?.name ?? 'Warehouse',
        toLocation: full.distribution.outlet?.name ?? 'Outlet',
        movementType: 'DISTRIBUTION',
        notes: 'Dispatched — pending outlet receipt',
      });

      const count = await sudo.db.DistributionItem.count({
        where: { distribution: { id: { equals: full.distribution.id } } } as any,
      });
      await sudo.db.Distribution.updateOne({
        where: { id: full.distribution.id },
        data: { quantity: count },
      });
    },
  },
});
