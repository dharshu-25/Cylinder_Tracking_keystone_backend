import { list } from '@keystone-6/core';
import { text, password, select, checkbox, relationship, timestamp } from '@keystone-6/core/fields';
import { trackingFields } from '../utils/commonFields';
import { ROLES } from '../access/roles';
import { isSignedIn, isSuperAdmin, hasCapability, notDeleted } from '../access';
import { withAudit } from '../hooks/audit';
import { restrictDelete } from '../hooks/restrictDelete';

export const User = list({
  access: {
    operation: {
      query: isSignedIn,
      create: hasCapability('manage_users'),
      update: isSignedIn, // self-update allowed; field/filter rules below restrict scope
      delete: isSuperAdmin,
    },
    filter: {
      query: notDeleted,
      // Non-admins may only update their own record
      update: ({ session }: any) => {
        if (isSuperAdmin({ session })) return true;
        return { id: { equals: session?.itemId } };
      },
    },
  },
  ui: {
    labelField: 'name',
    listView: { initialColumns: ['name', 'email', 'role', 'isActive'] },
  },
  fields: {
    name: text({ validation: { isRequired: true } }),
    email: text({
      validation: { isRequired: true },
      isIndexed: 'unique',
    }),
    password: password({
      validation: { isRequired: true, length: { min: 8 } },
      access: {
        // Only the user themselves or a super admin can read/update the hash flag
        update: ({ session, item }: any) =>
          isSuperAdmin({ session }) || session?.itemId === item?.id,
      },
    }),
    role: select({
      type: 'enum',
      options: ROLES,
      defaultValue: 'VIEWER',
      validation: { isRequired: true },
      access: {
        // role can only be changed by users who can manage users
        update: hasCapability('manage_users'),
      },
    }),
    phone: text(),
    // Optional scoping of a user to a warehouse / outlet
    warehouse: relationship({ ref: 'Warehouse.staff', many: false }),
    outlet: relationship({ ref: 'Outlet.staff', many: false }),
    lastLogin: timestamp({ ui: { itemView: { fieldMode: 'read' } } }),
    resetToken: text({
      access: { read: isSuperAdmin, update: isSuperAdmin },
      ui: {
        listView: { fieldMode: 'hidden' },
        itemView: { fieldMode: 'hidden' },
        createView: { fieldMode: 'hidden' },
      },
    }),
    resetTokenExpiry: timestamp({
      ui: {
        listView: { fieldMode: 'hidden' },
        itemView: { fieldMode: 'hidden' },
        createView: { fieldMode: 'hidden' },
      },
    }),
    // audit / soft-delete + reverse relations
    auditLogs: relationship({ ref: 'AuditLog.user', many: true }),
    ...trackingFields,
  },
  hooks: {
    ...withAudit('User'),
    ...restrictDelete([
      { list: 'CylinderMovement', field: 'user', label: 'movement record' },
      { list: 'Issue', field: 'reportedBy', label: 'reported issue' },
      { list: 'OutletTransfer', field: 'sourceUser', label: 'outlet transfer' },
    ]),
  },
});
