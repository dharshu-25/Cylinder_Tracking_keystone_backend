import { timestamp, checkbox } from '@keystone-6/core/fields';

/**
 * Common fields mixed into every list:
 *  - createdAt / updatedAt audit timestamps
 *  - soft delete (isActive + deletedAt)
 *
 * Soft delete strategy: rows are never hard-deleted by app users; instead
 * `deletedAt` is stamped and access `filter` hides them (see access/index.ts).
 */
export const trackingFields = {
  isActive: checkbox({
    defaultValue: true,
    ui: { description: 'Active flag (uncheck to deactivate)' },
  }),
  deletedAt: timestamp({
    ui: {
      itemView: { fieldMode: 'read' },
      listView: { fieldMode: 'hidden' },
      createView: { fieldMode: 'hidden' },
    },
  }),
  createdAt: timestamp({
    defaultValue: { kind: 'now' },
    ui: { itemView: { fieldMode: 'read' }, createView: { fieldMode: 'hidden' } },
  }),
  updatedAt: timestamp({
    db: { updatedAt: true },
    ui: { itemView: { fieldMode: 'read' }, createView: { fieldMode: 'hidden' } },
  }),
};
