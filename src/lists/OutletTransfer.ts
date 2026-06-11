import { list } from '@keystone-6/core';
import { text, timestamp, relationship } from '@keystone-6/core/fields';
import { trackingFields } from '../utils/commonFields';
import { operationAccess } from '../access';
import { withAudit } from '../hooks/audit';
import { mergeHooks } from '../utils/hooks';
import { generateDocNumber } from '../services/numbering';
import { moveCylinder } from '../services/movement';

/**
 * Outlet Transfer — Outlet → Outlet.
 * Ownership of each cylinder moves to the destination outlet; future returns
 * are accounted against it. Business rules: update inventory + movement ledger.
 */
export const OutletTransfer = list({
  access: operationAccess('op_outlet_transfer'),
  ui: {
    labelField: 'transferNumber',
    listView: { initialColumns: ['transferNumber', 'transferDate', 'sourceOutlet', 'destinationOutlet'] },
  },
  fields: {
    transferNumber: text({
      isIndexed: 'unique',
      ui: { createView: { fieldMode: 'hidden' }, itemView: { fieldMode: 'read' } },
    }),
    transferDate: timestamp({ defaultValue: { kind: 'now' }, validation: { isRequired: true } }),
    sourceOutlet: relationship({ ref: 'Outlet', many: false }),
    destinationOutlet: relationship({ ref: 'Outlet', many: false }),
    sourceUser: relationship({ ref: 'User', many: false }),
    destinationUser: relationship({ ref: 'User', many: false }),
    // cylinders being transferred
    cylinders: relationship({ ref: 'Cylinder', many: true }),
    ...trackingFields,
  },
  hooks: mergeHooks(
    {
      resolveInput: async ({ operation, resolvedData, context }: any) => {
        if (operation === 'create' && !resolvedData.transferNumber) {
          resolvedData.transferNumber = await generateDocNumber(context, 'OutletTransfer', 'transferNumber');
        }
        return resolvedData;
      },
      validateInput: async ({ resolvedData, addValidationError }: any) => {
        const src = resolvedData.sourceOutlet?.connect?.id;
        const dst = resolvedData.destinationOutlet?.connect?.id;
        if (src && dst && src === dst) {
          addValidationError('Source and destination outlet must be different.');
        }
      },
      afterOperation: async ({ operation, item, context }: any) => {
        if (operation !== 'create' || !item) return;
        const sudo = context.sudo();
        const full = await sudo.query.OutletTransfer.findOne({
          where: { id: item.id.toString() },
          query: 'sourceOutlet { name } destinationOutlet { id name } cylinders { id rfidNumber }',
        });
        if (!full?.cylinders?.length) return;
        for (const cyl of full.cylinders) {
          await moveCylinder(context, {
            cylinderId: cyl.id,
            rfidNumber: cyl.rfidNumber ?? '',
            newStatus: 'AT_OUTLET',
            toLocation: full.destinationOutlet?.name ?? 'Outlet',
            fromLocation: full.sourceOutlet?.name ?? 'Outlet',
            movementType: 'OUTLET_TRANSFER',
            outletId: full.destinationOutlet?.id ?? null,
          });
        }
      },
    },
    withAudit('OutletTransfer')
  ),
});
