import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import { boolT, u32T } from '../../../../core/ir/types.js';
import type { LoweringScope } from '../../context.js';
import { eachExpr } from '../../../../core/ir/visit.js';
import { MAX_ELEMENTS_OUTSIDE_STORAGE } from '../../array-limits/limits.js';
import { isLargeZero, largeZeroElement } from '../../large-zero/marker.js';

function repeatedElement(value: Expr): { element: Expr; count: number } | undefined {
  if (isLargeZero(value)) return { element: largeZeroElement(value), count: value.type.size! };
  if (value.op !== 'construct' || value.type.kind !== 'array') return undefined;
  const [first, ...rest] = value.args;
  if (first === undefined || value.args.length <= MAX_ELEMENTS_OUTSIDE_STORAGE) return undefined;
  return rest.every((a) => a === first) ? { element: first, count: value.args.length } : undefined;
}

function readsOnlyLocalValues(e: Expr, scope: LoweringScope): boolean {
  switch (e.op) {
    case 'lit':
    case 'constref':
    case 'overrideref':
    case 'param':
      return true;
    case 'varref': {
      const kind = scope.resolveIr(e.name)?.kind;
      return kind === 'local' || kind === 'param';
    }
    case 'unop':
      return readsOnlyLocalValues(e.a, scope);
    case 'binop':
    case 'compare':
      return readsOnlyLocalValues(e.a, scope) && readsOnlyLocalValues(e.b, scope);
    case 'construct':
      return e.args.every((a) => readsOnlyLocalValues(a, scope));
    default:
      return false;
  }
}

function callsNothing(e: Expr): boolean {
  let calls = false;
  eachExpr(e, (x) => {
    if (x.op === 'call') calls = true;
  });
  return !calls;
}

export function repeatedAssign(target: Expr, value: Expr, scope: LoweringScope): Stmt | undefined {
  const repeated = repeatedElement(value);
  if (
    repeated === undefined ||
    value.type.kind !== 'array' ||
    !callsNothing(target) ||
    !readsOnlyLocalValues(repeated.element, scope)
  )
    return undefined;
  const name = scope.defineTemp('_rep', u32T, true);
  const i: Expr = { op: 'varref', type: u32T, name };
  const place: Expr = { op: 'index', type: value.type.elem, base: target, idx: i };
  const { element, count } = repeated;
  const one = repeatedAssign(place, element, scope) ?? {
    s: 'assign',
    target: place,
    expr: element,
  };
  return {
    s: 'for',
    init: { s: 'var', name, type: u32T, init: { op: 'lit', type: u32T, value: 0 } },
    cond: {
      op: 'compare',
      type: boolT,
      cop: '<',
      a: i,
      b: { op: 'lit', type: u32T, value: count },
    },
    update: {
      s: 'assign',
      target: i,
      expr: { op: 'binop', type: u32T, bop: '+', a: i, b: { op: 'lit', type: u32T, value: 1 } },
    },
    body: [one],
  };
}
