import { list } from '@keystone-6/core';
import { text, select, timestamp, relationship, image } from '@keystone-6/core/fields';
import { trackingFields } from '../utils/commonFields';
import { isSignedIn, hasCapability, isSuperAdmin, notDeleted } from '../access';
import { withAudit } from '../hooks/audit';
import { mergeHooks } from '../utils/hooks';
import { recordMovement } from '../services/movement';
import { generateDocNumber } from '../services/numbering';
import type { Session } from '../types';

/**
 * Damage & Issue Tracking.
 * Anyone who can manage issues may report; resolution requires `resolve_issues`.
 */
export const Issue = list({
  access: {
    operation: {
      query: isSignedIn,
      create: hasCapability('manage_issues'),
      update: hasCapability('manage_issues'),
      delete: isSuperAdmin,
    },
    filter: { query: notDeleted, update: notDeleted },
  },
  ui: {
    labelField: 'issueNumber',
    listView: { initialColumns: ['issueNumber', 'issueType', 'rfidNumber', 'currentLocation', 'status', 'reportDate'] },
  },
  fields: {
    issueNumber: text({
      isIndexed: 'unique',
      ui: { createView: { fieldMode: 'hidden' }, itemView: { fieldMode: 'read' } },
    }),
    cylinder: relationship({ ref: 'Cylinder.issues', many: false }),
    rfidNumber: text({ label: 'RFID Number' }),
    brand: relationship({ ref: 'Brand', many: false }),
    currentLocation: text(),
    issueType: select({
      type: 'enum',
      options: [
        { value: 'LEAKAGE', label: 'Leakage' },
        { value: 'LOW_WEIGHT', label: 'Low Weight' },
        { value: 'DAMAGE', label: 'Damage' },
        { value: 'RFID_ISSUE', label: 'RFID Issue' },
        { value: 'OTHER', label: 'Other' },
      ],
      validation: { isRequired: true },
    }),
    remarks: text({ ui: { displayMode: 'textarea' } }),
    image: image({ storage: 'local_images' }),
    reportedBy: relationship({ ref: 'User', many: false }),
    reportDate: timestamp({ defaultValue: { kind: 'now' } }),
    resolutionNotes: text({
      ui: { displayMode: 'textarea' },
      access: { update: hasCapability('resolve_issues') },
    }),
    status: select({
      type: 'enum',
      options: [
        { value: 'OPEN', label: 'Open' },
        { value: 'INVESTIGATING', label: 'Investigating' },
        { value: 'RESOLVED', label: 'Resolved' },
      ],
      defaultValue: 'OPEN',
      access: { update: hasCapability('resolve_issues') },
    }),
    ...trackingFields,
  },
  hooks: mergeHooks(
    {
      resolveInput: async ({ operation, resolvedData, context }: any) => {
        if (operation === 'create') {
          if (!resolvedData.issueNumber) {
            resolvedData.issueNumber = await generateDocNumber(context, 'Issue', 'issueNumber');
          }
          // auto-set reportedBy from the logged-in user (session lives on context)
          if (!resolvedData.reportedBy && context.session?.itemId) {
            resolvedData.reportedBy = { connect: { id: context.session.itemId } };
          }
          // auto-fill Brand + Location from the scanned cylinder
          const cylId = resolvedData.cylinder?.connect?.id;
          if (cylId && (!resolvedData.brand || !resolvedData.currentLocation)) {
            const cyl = await context.sudo().query.Cylinder.findOne({
              where: { id: cylId },
              query: 'currentLocation brand { id }',
            });
            if (!resolvedData.brand && cyl?.brand?.id) {
              resolvedData.brand = { connect: { id: cyl.brand.id } };
            }
            if (!resolvedData.currentLocation && cyl?.currentLocation) {
              resolvedData.currentLocation = cyl.currentLocation;
            }
          }
        }
        return resolvedData;
      },
      afterOperation: async ({ operation, item, context }: any) => {
        // Log a DAMAGE movement when a new damage/leakage issue is reported
        if (operation === 'create' && item?.cylinderId &&
            ['DAMAGE', 'LEAKAGE', 'LOW_WEIGHT'].includes(item.issueType)) {
          await recordMovement(context, {
            cylinderId: item.cylinderId.toString(),
            rfidNumber: item.rfidNumber ?? '',
            movementType: 'DAMAGE',
            fromLocation: item.currentLocation ?? null,
            toLocation: item.currentLocation ?? null,
            notes: `Issue ${item.issueNumber}: ${item.issueType}`,
          });
        }
      },
    },
    withAudit('Issue')
  ),
});
