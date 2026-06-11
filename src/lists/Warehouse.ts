import { list, graphql } from '@keystone-6/core';
import { text, relationship, virtual } from '@keystone-6/core/fields';
import { trackingFields } from '../utils/commonFields';
import { masterAccess } from '../access';
import { withAudit } from '../hooks/audit';
import { restrictDelete } from '../hooks/restrictDelete';

export const Warehouse = list({
  access: masterAccess('manage_masters'),
  ui: {
    labelField: 'name',
    listView: { initialColumns: ['name', 'code', 'location', 'managerName', 'stockCount', 'isActive'] },
  },
  fields: {
    name: text({ validation: { isRequired: true }, label: 'Warehouse Name' }),
    code: text({ validation: { isRequired: true }, isIndexed: 'unique', label: 'Warehouse Code' }),
    location: text(),
    managerName: text(),
    phone: text(),

    // Relationships
    outlets: relationship({ ref: 'Outlet.warehouse', many: true }),
    staff: relationship({ ref: 'User.warehouse', many: true }),
    cylinders: relationship({ ref: 'Cylinder.currentWarehouse', many: true }),

    // Virtual: current stock at this warehouse
    stockCount: virtual({
      field: graphql.field({
        type: graphql.Int,
        resolve: async (item, _a, context) =>
          context.query.Cylinder.count({
            where: {
              currentWarehouse: { id: { equals: item.id.toString() } },
              currentStatus: { equals: 'ASSIGNED' },
              deletedAt: { equals: null },
            },
          }),
      }),
    }),

    ...trackingFields,
  },
  hooks: {
    ...withAudit('Warehouse'),
    ...restrictDelete([
      { list: 'Outlet', field: 'warehouse', label: 'outlet' },
      { list: 'User', field: 'warehouse', label: 'user' },
      { list: 'Cylinder', field: 'currentWarehouse', label: 'cylinder' },
    ]),
  },
});
