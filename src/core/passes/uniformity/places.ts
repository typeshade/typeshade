import type { Expr } from '../../ir/nodes.js';
import type { Known, Env, Flow } from './types.js';

// Why: WGSL taints a written variable with every index of the target, and Tint refuses
// `a[u32(x)] = y` followed by a read of `a[0]` on a non-uniform `x` (measured).
export function targetIndices(target: Expr): Expr[] {
  switch (target.op) {
    case 'index':
      return [target.idx, ...targetIndices(target.base)];
    case 'member':
      return targetIndices(target.base);
    default:
      return [];
  }
}

export function rootVarref(target: Expr): string | undefined {
  switch (target.op) {
    case 'varref':
    case 'param':
      return target.name;
    case 'member':
      return rootVarref(target.base);
    case 'index':
      return rootVarref(target.base);
    default:
      return undefined;
  }
}

// Why: the object that a lifted closure writes is a `param` of it, where a function writes its own
// parameter as a `varref`.
export const isCaptured = (target: Expr): boolean =>
  target.op === 'member' || target.op === 'index' ? isCaptured(target.base) : target.op === 'param';

export function bind(flow: Flow, name: string, value: Known | undefined): Env {
  const next = new Map(flow.env);
  if (value === undefined) next.delete(name);
  else next.set(name, value);
  return next;
}
