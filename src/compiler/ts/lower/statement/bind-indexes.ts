import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import type { LoweringScope } from '../../context.js';

function readsNoPlace(e: Expr): boolean {
  switch (e.op) {
    case 'lit':
    case 'constref':
    case 'overrideref':
    case 'varref':
    case 'param':
      return true;
    case 'binop':
    case 'compare':
      return readsNoPlace(e.a) && readsNoPlace(e.b);
    case 'unop':
      return readsNoPlace(e.a);
    default:
      return false;
  }
}

export function bindIndexes(e: Expr, scope: LoweringScope, out: Stmt[]): Expr {
  switch (e.op) {
    case 'member':
      return { ...e, base: bindIndexes(e.base, scope, out) };
    case 'index': {
      const base = bindIndexes(e.base, scope, out);
      if (readsNoPlace(e.idx) && !scope.runsCode(e.idx)) return { ...e, base };
      const name = scope.defineTemp('_swi', e.idx.type);
      out.push({ s: 'let', name, expr: e.idx });
      return { ...e, base, idx: { op: 'varref', type: e.idx.type, name } };
    }
    default:
      return e;
  }
}
