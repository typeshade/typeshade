import type { Expr } from '../../ir/nodes.js';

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
