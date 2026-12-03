import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import { boolT, u32T } from '../../../../core/ir/types.js';
import type { LoweringScope } from '../../context.js';
import { eachExpr } from '../../../../core/ir/visit.js';
import { MAX_ELEMENTS_OUTSIDE_STORAGE } from '../../array-limits/limits.js';

function repeatedElement(value: Expr): { element: Expr; count: number } | undefined {
  if (value.op !== 'construct' || value.type.kind !== 'array') return undefined;
  const [first, ...rest] = value.args;
  if (first === undefined || value.args.length <= MAX_ELEMENTS_OUTSIDE_STORAGE) return undefined;
  return rest.every((a) => a === first) ? { element: first, count: value.args.length } : undefined;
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
  if (repeated === undefined || value.type.kind !== 'array' || !callsNothing(target))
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
