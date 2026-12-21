import { fuseSlot } from '../fuse-scope.js';
import { heldArgument } from '../host-arity.js';
import { isResource } from '../host-record.js';
import type { KernelParam } from '../host-kernel.js';

export function takesResource(
  params: readonly KernelParam[] | undefined,
  args: readonly unknown[],
): boolean {
  return args.some((a, i) => {
    if (isResource(a)) return true;
    const held = params === undefined || params[i]?.k === 'array' ? heldArgument(a) : undefined;
    return held !== undefined && (isResource(held.array) || isResource(held.length));
  });
}

export function siteWanted(params: readonly KernelParam[] | undefined, args: readonly unknown[]) {
  return fuseSlot.active !== undefined || takesResource(params, args);
}

export function siteWantedFor(
  entryBindings: readonly { readonly name: string }[],
  bindings: unknown,
): boolean {
  return (
    fuseSlot.active !== undefined ||
    (typeof bindings === 'object' &&
      bindings !== null &&
      entryBindings.some((b) => isResource((bindings as Record<string, unknown>)[b.name])))
  );
}
