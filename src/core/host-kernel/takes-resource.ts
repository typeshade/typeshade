import { heldArgument } from '../host-arity.js';
import { isResource } from '../host-record.js';
import type { KernelParam } from '../host-kernel.js';

export function takesResource(params: readonly KernelParam[], args: readonly unknown[]): boolean {
  return args.some((a, i) => {
    if (isResource(a)) return true;
    const held = params[i]?.k === 'array' ? heldArgument(a) : undefined;
    return held !== undefined && (isResource(held.array) || isResource(held.length));
  });
}
