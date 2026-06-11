import { list, graphql } from '@keystone-6/core';
import { text, relationship, virtual } from '@keystone-6/core/fields';
import { trackingFields } from '../utils/commonFields';
import { masterAccess } from '../access';
import { withAudit } from '../hooks/audit';
import { restrictDelete } from '../hooks/restrictDelete';

export const Outlet = list({
  access: masterAccess('manage_masters'),
  ui: {
    labelField: 'name',
    listView: { initialColumns: ['name', 'code', 'warehouse', 'managerName', 'stockCount', 'isActive'] },
  },
  fields: {
    name: text({ validation: { isRequired: true }, label: 'Outlet Name' }),
    code: text({ validation: { isRequired: true }, isIndexed: 'unique', label: 'Outlet Code' }),
    warehouse: relationship({ ref: 'Warehouse.outlets', many: false }),
    managerName: text(),
    phone: text(),
    address: text({ ui: { displayMode: 'textarea' } }),

    // Relationships
    staff: relationship({ ref: 'User.outlet', many: true }),
    cylinders: relationship({ ref: 'Cylinder.currentOutlet', many: true }),

    // Virtual: current stock at this outlet
    stockCount: virtual({
      field: graphql.field({
        type: graphql.Int,
        resolve: async (item, _a, context) =>
          context.query.Cylinder.count({
            where: {
              currentOutlet: { id: { equals: item.id.toString() } },
              currentStatus: { equals: 'AT_OUTLET' },
              deletedAt: { equals: null },
            },
          }),
      }),
    }),

    ...trackingFields,
  },
  hooks: {
    ...withAudit('Outlet'),
    ...restrictDelete([
      { list: 'User', field: 'outlet', label: 'user' },
      { list: 'Cylinder', field: 'currentOutlet', label: 'cylinder' },
    ]),
  },
});
