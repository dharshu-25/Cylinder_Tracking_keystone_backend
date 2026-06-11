/**
 * Audit logging hook factory.
 *
 * Attach `withAudit('Brand')` spread into a list's `hooks` to automatically
 * record CREATE / UPDATE / DELETE into the AuditLog list, capturing old & new
 * data snapshots and the acting user.
 *
 * Usage:
 *   hooks: { ...withAudit('Brand') }
 */
export function withAudit(moduleName: string) {
  return {
    afterOperation: async ({ operation, item, originalItem, context }: any) => {
      try {
        const sudo = context.sudo();
        const userId = context.session?.itemId ?? null;
        const entityId = (item?.id ?? originalItem?.id ?? '').toString();

        const action =
          operation === 'create' ? 'CREATE' : operation === 'update' ? 'UPDATE' : 'DELETE';

        await sudo.db.AuditLog.createOne({
          data: {
            module: moduleName,
            action,
            entityId,
            oldData: originalItem ? sanitize(originalItem) : null,
            newData: item ? sanitize(item) : null,
            ...(userId ? { user: { connect: { id: userId } } } : {}),
          } as any,
        });
      } catch (err) {
        // Never let audit failure break the primary operation.
        console.error(`[audit] failed for ${moduleName}.${operation}:`, err);
      }
    },
  };
}

/** Strip noisy / sensitive fields before persisting a snapshot. */
function sanitize(obj: Record<string, any>): Record<string, any> {
  const { password, ...rest } = obj;
  return rest;
}

/**
 * Helper to record non-CRUD audit events (e.g. LOGIN, STATUS_CHANGE,
 * INVENTORY_MOVEMENT) from custom mutations.
 */
export async function logAudit(
  context: any,
  params: {
    module: string;
    action: string;
    entityId?: string;
    oldData?: any;
    newData?: any;
    userId?: string | null;
  }
): Promise<void> {
  try {
    const sudo = context.sudo();
    const userId = params.userId ?? context.session?.itemId ?? null;
    await sudo.db.AuditLog.createOne({
      data: {
        module: params.module,
        action: params.action,
        entityId: params.entityId ?? '',
        oldData: params.oldData ?? null,
        newData: params.newData ?? null,
        ...(userId ? { user: { connect: { id: userId } } } : {}),
      } as any,
    });
  } catch (err) {
    console.error('[audit] logAudit failed:', err);
  }
}
