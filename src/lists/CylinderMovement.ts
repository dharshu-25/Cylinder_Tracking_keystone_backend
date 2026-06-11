import { list } from '@keystone-6/core';
import { text, select, timestamp, relationship } from '@keystone-6/core/fields';
import { appendOnlyAccess } from '../access';

/**
 * Cylinder Movement Ledger — APPEND-ONLY.
 * Created automatically by every operation via services/movement.ts.
 * No update / delete (enforced by appendOnlyAccess).
 */
export const CylinderMovement = list({
  access: appendOnlyAccess(), // create is performed with sudo from services
  ui: {
    labelField: 'movementNumber',
    isHidden: false,
    listView: {
      initialColumns: ['movementNumber', 'movementType', 'rfidNumber', 'fromLocation', 'toLocation', 'createdAt'],
    },
    hideCreate: true,
    hideDelete: true,
  },
  fields: {
    movementNumber: text({ isIndexed: 'unique', ui: { itemView: { fieldMode: 'read' } } }),
    cylinder: relationship({ ref: 'Cylinder.movements', many: false }),
    rfidNumber: text({ label: 'RFID Number' }),
    fromLocation: text(),
    toLocation: text(),
    movementType: select({
      type: 'enum',
      options: [
        { value: 'AGENCY_RECEIPT', label: 'Agency Receipt' },
        { value: 'DISTRIBUTION', label: 'Distribution' },
        { value: 'OUTLET_TRANSFER', label: 'Outlet Transfer' },
        { value: 'RETURN', label: 'Return' },
        { value: 'DAMAGE', label: 'Damage' },
        { value: 'STATUS_CHANGE', label: 'Status Change' },
      ],
      validation: { isRequired: true },
    }),
    notes: text({ ui: { displayMode: 'textarea' } }),
    user: relationship({ ref: 'User', many: false }),
    createdAt: timestamp({ defaultValue: { kind: 'now' }, ui: { itemView: { fieldMode: 'read' } } }),
  },
});
