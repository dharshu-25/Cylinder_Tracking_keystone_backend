import { list } from '@keystone-6/core';
import { decimal, relationship, timestamp, select } from '@keystone-6/core/fields';
import { trackingFields } from '../utils/commonFields';
import { masterAccess } from '../access';
import { withAudit } from '../hooks/audit';
import { mergeHooks } from '../utils/hooks';

/**
 * Cylinder Weight Configuration.
 * Each row is a versioned weight config for a brand (history is preserved —
 * configs are never edited destructively; a new effective-dated row is added).
 * Gas Weight is auto-calculated: Gas = Total - Tare.
 */
export const CylinderWeightConfig = list({
  access: masterAccess('manage_masters'),
  ui: {
    listView: { initialColumns: ['brand', 'totalWeight', 'tareWeight', 'gasWeight', 'effectiveDate', 'status'] },
  },
  fields: {
    brand: relationship({ ref: 'Brand.weightConfigs', many: false }),
    totalWeight: decimal({ precision: 6, scale: 2, validation: { isRequired: true }, label: 'Total Weight (kg)' }),
    tareWeight: decimal({ precision: 6, scale: 2, validation: { isRequired: true }, label: 'Tare Weight (kg)' }),
    // Auto-calculated and persisted for fast querying / reporting
    gasWeight: decimal({
      precision: 6,
      scale: 2,
      label: 'Gas Weight (auto)',
      ui: { itemView: { fieldMode: 'read' }, createView: { fieldMode: 'hidden' } },
    }),
    effectiveDate: timestamp({ defaultValue: { kind: 'now' }, validation: { isRequired: true } }),
    status: select({
      type: 'enum',
      options: [
        { value: 'ACTIVE', label: 'Active' },
        { value: 'SUPERSEDED', label: 'Superseded' },
      ],
      defaultValue: 'ACTIVE',
    }),
    ...trackingFields,
  },
  hooks: mergeHooks(
    {
      resolveInput: async ({ resolvedData, item }: any) => {
        const total = Number(resolvedData.totalWeight ?? item?.totalWeight ?? 0);
        const tare = Number(resolvedData.tareWeight ?? item?.tareWeight ?? 0);
        if (resolvedData.totalWeight !== undefined || resolvedData.tareWeight !== undefined) {
          resolvedData.gasWeight = (total - tare).toFixed(2);
        }
        return resolvedData;
      },
      validateInput: async ({ resolvedData, item, addValidationError }: any) => {
        const total = Number(resolvedData.totalWeight ?? item?.totalWeight ?? 0);
        const tare = Number(resolvedData.tareWeight ?? item?.tareWeight ?? 0);
        if (tare <= 0 || total <= 0) addValidationError('Total and Tare weight must be positive.');
        if (tare >= total) addValidationError('Tare weight must be less than total weight.');
      },
      afterOperation: async ({ operation, item, context }: any) => {
        // Maintain history: when a new ACTIVE config is added, supersede older active ones for the brand.
        if (operation === 'create' && item?.status === 'ACTIVE') {
          const sudo = context.sudo();
          const brandId = (item as any).brandId;
          if (brandId) {
            const others = await sudo.db.CylinderWeightConfig.findMany({
              where: {
                brand: { id: { equals: brandId.toString() } },
                status: { equals: 'ACTIVE' },
                id: { not: { equals: item.id.toString() } },
              } as any,
            });
            if (others.length) {
              // Keystone db.updateMany expects an array of { where, data }.
              await sudo.db.CylinderWeightConfig.updateMany({
                data: others.map((o: any) => ({ where: { id: o.id }, data: { status: 'SUPERSEDED' } })),
              });
            }
          }
        }
      },
    },
    withAudit('CylinderWeightConfig')
  ),
});
