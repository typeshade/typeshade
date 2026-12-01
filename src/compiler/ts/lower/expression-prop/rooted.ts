import type { Expr } from '../../../../core/ir/nodes.js';
import { type LoweringScope } from '../../context.js';

export function rootedIn(e: Expr, scope: LoweringScope, spaces: readonly string[]): boolean {
  switch (e.op) {
    case 'param': {
      const b = scope.resolveIr(e.name);
      return b?.kind === 'param' && b.space !== undefined && spaces.includes(b.space);
    }
    case 'varref': {
      const b = scope.resolveIr(e.name);
      if (b === undefined) return false;
      if (b.space !== undefined && spaces.includes(b.space)) return true;
      return b.aliasOf !== undefined && rootedIn({ ...e, name: b.aliasOf }, scope, spaces);
    }
    case 'member':
      return rootedIn(e.base, scope, spaces);
    case 'index':
      return rootedIn(e.base, scope, spaces);
    default:
      return false;
  }
}

export function storageRooted(e: Expr, scope: LoweringScope): boolean {
  return rootedIn(e, scope, ['storage']);
}
