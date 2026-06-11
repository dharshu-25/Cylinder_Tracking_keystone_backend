import type { Capability } from './roles';
import { roleHas } from './roles';

/**
 * Access-control helpers for Keystone lists.
 *
 * Access functions are typed with `any` args on purpose: Keystone parametrises
 * access control over per-list TypeInfo generics, and a single shared helper
 * must be assignable across every list + field. `any` here keeps the helpers
 * reusable while the runtime shape (`session.data.role`) is guaranteed by our
 * session strategy.
 */

export const isSignedIn = ({ session }: any): boolean => !!session?.data?.isActive;

export const isSuperAdmin = ({ session }: any): boolean =>
  session?.data?.role === 'SUPER_ADMIN';

/** Operation-level access gated by a capability. */
export const hasCapability =
  (cap: Capability) =>
  ({ session }: any): boolean =>
    !!session?.data?.isActive && roleHas(session?.data?.role, cap);

/** Allow any signed-in user (read baseline). */
export const allowAuthenticated = ({ session }: any): boolean => isSignedIn({ session });

/** Deny everyone (used for hard-delete on append-only lists). */
export const denyAll = (): boolean => false;

/**
 * Soft-delete filter: hide rows where deletedAt is set, unless super admin.
 * Use as a `filter` access on query/update/delete.
 */
export const notDeleted = ({ session }: any) => {
  if (isSuperAdmin({ session })) return true; // super admin can see everything
  return { deletedAt: { equals: null } };
};

/**
 * Standard CRUD access block for MASTER data lists.
 * Read: any signed-in user. Mutations: gated by capability `cap`.
 */
export const masterAccess = (cap: Capability) => ({
  operation: {
    query: allowAuthenticated,
    create: hasCapability(cap),
    update: hasCapability(cap),
    delete: hasCapability(cap),
  },
  filter: {
    query: notDeleted,
    update: notDeleted,
    delete: notDeleted,
  },
});

/**
 * Access block for OPERATION lists (receipts, distributions, etc.).
 * Read: any signed-in user. Create/Update: capability. Hard delete: super admin only
 * (operations are corrected via reversing entries, not deletion).
 */
export const operationAccess = (cap: Capability) => ({
  operation: {
    query: allowAuthenticated,
    create: hasCapability(cap),
    update: hasCapability(cap),
    delete: isSuperAdmin,
  },
  filter: {
    query: notDeleted,
    update: notDeleted,
  },
});

/**
 * Append-only ledger access: read for all signed-in users.
 * Create/update/delete denied to ALL API callers — written exclusively by the
 * system via `context.sudo()` (which bypasses access), so it cannot be tampered
 * with through GraphQL.
 */
export const appendOnlyAccess = () => ({
  operation: {
    query: allowAuthenticated,
    create: denyAll,
    update: denyAll,
    delete: denyAll,
  },
});
