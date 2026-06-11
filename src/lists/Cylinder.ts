import { list, graphql } from '@keystone-6/core';
import { text, select, decimal, timestamp, relationship, virtual } from '@keystone-6/core/fields';
import { trackingFields } from '../utils/commonFields';
import { masterAccess, allowAuthenticated } from '../access';
import { withAudit } from '../hooks/audit';

/**
 * Cylinder Registry — the core asset.
 * currentStatus is one of exactly three values: ASSIGNED, AT_OUTLET, AVAILABLE.
 */
export const Cylinder = list({
  access: masterAccess('manage_cylinders'),
  ui: {
    labelField: 'rfidNumber',
    listView: {
      initialColumns: ['rfidNumber', 'brand', 'agency', 'currentStatus', 'currentLocation', 'remainingGas'],
    },
  },
  fields: {
    rfidNumber: text({
      validation: { isRequired: true },
      isIndexed: 'unique',
      label: 'RFID Number',
    }),

    brand: relationship({ ref: 'Brand.cylinders', many: false }),
    agency: relationship({ ref: 'PartnerAgency.cylinders', many: false }),

    purchaseCost: decimal({ precision: 10, scale: 2, label: 'Purchase Cost' }),
    purchaseDate: timestamp(),

    // Weights
    tareWeight: decimal({ precision: 6, scale: 2, label: 'Tare Weight (kg)' }),
    currentWeight: decimal({ precision: 6, scale: 2, label: 'Current Weight (kg)' }),

    // Location
    currentLocation: text({ label: 'Current Location (display)' }),
    currentWarehouse: relationship({ ref: 'Warehouse.cylinders', many: false }),
    currentOutlet: relationship({ ref: 'Outlet.cylinders', many: false }),

    currentStatus: select({
      type: 'enum',
      options: [
        { value: 'ASSIGNED', label: 'Assigned' },
        { value: 'AT_OUTLET', label: 'At Outlet' },
        { value: 'AVAILABLE', label: 'Available' },
      ],
      defaultValue: 'ASSIGNED',
      validation: { isRequired: true },
      access: { update: allowAuthenticated }, // operations update status via sudo hooks
    }),

    // Virtual: remaining gas = current - tare
    remainingGas: virtual({
      field: graphql.field({
        type: graphql.Float,
        resolve: (item: any) => {
          const cur = Number(item.currentWeight ?? 0);
          const tare = Number(item.tareWeight ?? 0);
          return Math.max(0, +(cur - tare).toFixed(2));
        },
      }),
    }),

    // Reverse relations
    movements: relationship({ ref: 'CylinderMovement.cylinder', many: true }),
    issues: relationship({ ref: 'Issue.cylinder', many: true }),

    ...trackingFields,
  },
  hooks: { ...withAudit('Cylinder') },
});
