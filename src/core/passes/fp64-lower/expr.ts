import { dslError } from '../../diagnostics/error.js';
import type { Expr } from '../../ir/nodes.js';
import { isF64, isVec64 } from '../../ir/types.js';
import { lowerCall } from './calls.js';
import { recordShapes, type LowerCtx } from './context.js';
import { selectedLanes } from './lanes.js';
import { mapType } from './mapping.js';
import { lowerCompare } from './comparisons.js';
import { lowerBinop, lowerUnop } from './operators.js';
import { pairLit } from './pair.js';
import { lowerConstruct, lowerIndex, lowerMember } from './shapes.js';
import { containsF64 } from './usage.js';

export function lowerExpr(e: Expr, ctx: LowerCtx): Expr {
  const walk = (x: Expr): Expr => lowerExpr(x, ctx);
  recordShapes(e.type, ctx);
  switch (e.op) {
    case 'lit':
      return isF64(e.type) ? pairLit(e.value as number) : e;
    case 'constref':
    case 'externref':
    case 'overrideref':
    case 'param':
    case 'varref':
      return containsF64(e.type) ? { ...e, type: mapType(e.type) } : e;
    case 'binop':
      return lowerBinop(e, ctx, walk);
    case 'unop':
      return lowerUnop(e, ctx, walk);
    case 'compare':
      return lowerCompare(e, ctx, walk);
    case 'logical':
      return { ...e, a: walk(e.a), b: walk(e.b) };
    case 'call':
      return lowerCall(e, ctx, walk);
    case 'member':
      return lowerMember(e, ctx, walk);
    case 'construct':
      return lowerConstruct(e, ctx, walk);
    case 'select':
      return isVec64(e.type) && e.cond.type.kind === 'vec'
        ? selectedLanes(ctx, e.type.n, walk(e.ifFalse), walk(e.ifTrue), walk(e.cond))
        : {
            ...e,
            type: mapType(e.type),
            cond: walk(e.cond),
            ifTrue: walk(e.ifTrue),
            ifFalse: walk(e.ifFalse),
          };
    case 'index':
      return lowerIndex(e, ctx, walk);
    case 'matchExpr': {
      if (isF64(e.scrutinee.type))
        throw dslError('SD0041', 'matchExpr scrutinee must be an integer scalar, got f64');
      return {
        ...e,
        type: mapType(e.type),
        scrutinee: walk(e.scrutinee),
        cases: e.cases.map(([v, x]) => [v, walk(x)] as const),
        default: walk(e.default),
      };
    }
  }
}
