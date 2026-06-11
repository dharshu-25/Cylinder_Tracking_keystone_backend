/**
 * Compose multiple Keystone hook objects so that same-named lifecycle hooks
 * (e.g. two `afterOperation`s) are chained and all run in order, instead of
 * the later spread silently overwriting the earlier one.
 *
 *   hooks: mergeHooks(myHooks, withAudit('Brand'))
 */
type AnyHooks = Record<string, any>;

const HOOK_NAMES = [
  'resolveInput',
  'validateInput',
  'validateDelete',
  'beforeOperation',
  'afterOperation',
] as const;

export function mergeHooks(...hookObjects: AnyHooks[]): AnyHooks {
  const merged: AnyHooks = {};

  for (const name of HOOK_NAMES) {
    const fns = hookObjects.map((h) => h?.[name]).filter(Boolean);
    if (fns.length === 0) continue;

    if (name === 'resolveInput') {
      // resolveInput must thread resolvedData through each function.
      merged[name] = async (args: any) => {
        let resolvedData = args.resolvedData;
        for (const fn of fns) {
          resolvedData = (await fn({ ...args, resolvedData })) ?? resolvedData;
        }
        return resolvedData;
      };
    } else {
      merged[name] = async (args: any) => {
        for (const fn of fns) await fn(args);
      };
    }
  }

  return merged;
}
