import { logicalTypeKey as typeKey } from '../optional.js';
import type { Expr } from '../../../core/ir/nodes.js';
import { eachExpr } from '../../../core/ir/visit.js';
import type { LoweringScope } from '../context.js';
import { foldConstNumber } from './fold-const.js';

const EXACT_CALLS: ReadonlySet<string> = new Set([
  ...['f32', 'f64', 'i32', 'u32'],
  ...['abs', 'ceil', 'floor', 'max', 'min', 'round', 'sign', 'trunc'],
]);

export function namesOneNumber(expr: Expr, scope: LoweringScope): boolean {
  if (expr.op !== 'varref' && expr.op !== 'constref') return false;
  return scope.resolveIr(expr.name)?.isOneNumber === true;
}

const dividesInF32 = (e: Expr): boolean =>
  e.op === 'binop' && (e.bop === '/' || e.bop === '%') && typeKey(e.type) === 'f32';

export function foldsExactly(expr: Expr, scope: LoweringScope): boolean {
  let exact = true;
  eachExpr(expr, (e) => {
    const value = foldConstNumber(e, scope);
    const named = e.op === 'varref' || e.op === 'param' || e.op === 'constref';
    if (named && !namesOneNumber(e, scope)) exact = false;
    if (dividesInF32(e)) exact = false;
    if (e.op === 'call' && !EXACT_CALLS.has(e.fn)) exact = false;
    if (value === undefined || roundedAs(e, value) !== value) exact = false;
  });
  return exact;
}

export const roundedAs = (expr: Expr, value: number): number =>
  typeKey(expr.type) === 'f64' ? value : Math.fround(value);
