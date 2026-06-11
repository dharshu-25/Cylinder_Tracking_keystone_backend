import { list } from '@keystone-6/core';
import { text, select, json, timestamp, relationship } from '@keystone-6/core/fields';
import { isSuperAdmin, denyAll } from '../access';

/**
 * Audit Log — APPEND-ONLY, system-written.
 * Tracks logins, CRUD, status changes, inventory movements, issue reporting.
 * Read restricted to super admins (and reports). Never updated/deleted.
 */
export const AuditLog = list({
  access: {
    operation: {
      query: isSuperAdmin,
      create: denyAll, // written exclusively via sudo (bypasses access)
      update: denyAll,
      delete: denyAll,
    },
  },
  ui: {
    labelField: 'action',
    isHidden: ({ session }: any) => session?.data?.role !== 'SUPER_ADMIN',
    listView: { initialColumns: ['module', 'action', 'entityId', 'user', 'createdAt'] },
    hideCreate: true,
    hideDelete: true,
  },
  fields: {
    module: text({ validation: { isRequired: true } }),
    action: select({
      type: 'enum',
      options: [
        { value: 'LOGIN', label: 'Login' },
        { value: 'LOGOUT', label: 'Logout' },
        { value: 'CREATE', label: 'Create' },
        { value: 'UPDATE', label: 'Update' },
        { value: 'DELETE', label: 'Delete' },
        { value: 'STATUS_CHANGE', label: 'Status Change' },
        { value: 'INVENTORY_MOVEMENT', label: 'Inventory Movement' },
        { value: 'ISSUE_REPORT', label: 'Issue Report' },
        { value: 'PASSWORD_RESET', label: 'Password Reset' },
      ],
      validation: { isRequired: true },
    }),
    entityId: text(),
    oldData: json(),
    newData: json(),
    user: relationship({ ref: 'User.auditLogs', many: false }),
    ipAddress: text(),
    createdAt: timestamp({ defaultValue: { kind: 'now' }, ui: { itemView: { fieldMode: 'read' } } }),
  },
});
