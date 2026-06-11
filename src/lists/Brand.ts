import { list, graphql } from '@keystone-6/core';
import { text, decimal, image, relationship, virtual } from '@keystone-6/core/fields';
import { trackingFields } from '../utils/commonFields';
import { masterAccess } from '../access';
import { withAudit } from '../hooks/audit';
import { restrictDelete } from '../hooks/restrictDelete';

export const Brand = list({
  access: masterAccess('manage_masters'),
  ui: {
    labelField: 'name',
    listView: { initialColumns: ['name', 'standardWeight', 'agencyCount', 'isActive'] },
  },
  fields: {
    name: text({
      validation: { isRequired: true },
      isIndexed: 'unique',
      label: 'Brand Name',
    }),
    logo: image({ storage: 'local_images' }),
    standardWeight: decimal({
      precision: 6,
      scale: 2,
      validation: { isRequired: true },
      label: 'Standard Weight (kg)',
    }),

    // Relationships
    agencies: relationship({ ref: 'PartnerAgency.brand', many: true }),
    weightConfigs: relationship({ ref: 'CylinderWeightConfig.brand', many: true }),
    cylinders: relationship({ ref: 'Cylinder.brand', many: true }),

    // Virtual: live agency count
    agencyCount: virtual({
      field: graphql.field({
        type: graphql.Int,
        resolve: async (item, _args, context) =>
          context.query.PartnerAgency.count({
            where: { brand: { id: { equals: item.id.toString() } }, deletedAt: { equals: null } },
          }),
      }),
    }),

    ...trackingFields,
  },
  hooks: {
    ...withAudit('Brand'),
    ...restrictDelete([
      { list: 'PartnerAgency', field: 'brand', label: 'partner agency', plural: 'partner agencies' },
      { list: 'Cylinder', field: 'brand', label: 'cylinder' },
      { list: 'CylinderWeightConfig', field: 'brand', label: 'weight configuration' },
    ]),
  },
});
