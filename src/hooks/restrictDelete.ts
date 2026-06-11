/**
 * Referential-integrity guard for master records.
 *
 * Blocks deletion of a record while other records still reference it, and
 * returns a clear validation message naming what is still linked.
 *
 * Usage (spread into a list's `hooks`):
 *   hooks: {
 *     ...withAudit('Brand'),
 *     ...restrictDelete([
 *       { list: 'PartnerAgency', field: 'brand', label: 'partner agency', plural: 'partner agencies' },
 *       { list: 'Cylinder',      field: 'brand', label: 'cylinder' },
 *     ]),
 *   }
 */
export type DependentCheck = {
  list: string;          // Keystone list key of the dependent records
  field: string;         // relationship field on the dependent pointing back here
  label: string;         // singular human label, e.g. "partner agency"
  plural?: string;       // optional plural, defaults to label + "s"
};

export function restrictDelete(checks: DependentCheck[]) {
  return {
    validateDelete: async ({ item, context, addValidationError }: any) => {
      const sudo = context.sudo();
      for (const c of checks) {
        let count = 0;
        try {
          count = await sudo.query[c.list].count({
            where: { [c.field]: { id: { equals: item.id.toString() } } },
          });
        } catch (err) {
          // If a dependent list/field can't be queried, don't block on it.
          console.error(`[restrictDelete] count failed for ${c.list}.${c.field}:`, err);
          continue;
        }
        if (count > 0) {
          const noun = count === 1 ? c.label : c.plural ?? `${c.label}s`;
          addValidationError(
            `Cannot delete — still linked to ${count} ${noun}. Reassign or remove ${count === 1 ? 'it' : 'them'} first.`
          );
        }
      }
    },
  };
}
