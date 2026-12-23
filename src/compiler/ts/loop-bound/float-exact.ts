import { logicalTypeKey as typeKey } from '../optional.js';
import type { Expr } from '../../../core/ir/nodes.js';
import { scalarBin } from '../../../core/scalar-arith.js';
import type { LoweringScope } from '../context.js';
import { settledFloat } from '../settle-constants.js';
import { foldConstNumber } from './fold-const.js';

const EXACT_CALLS: ReadonlySet<string> = new Set([
  ...['f32', 'f64', 'i32', 'u32'],
  ...['abs', 'ceil', 'floor', 'max', 'min', 'round', 'sign', 'trunc'],
]);

const lit = (e: Expr, value: number): Expr => ({ op: 'lit', type: e.type, value });

export const roundedAs = (expr: Pick<Expr, 'type'>, value: number): number =>
  typeKey(expr.type) === 'f32' ? Math.fround(value) : value;

function computed(expr: Expr, scope: LoweringScope): number | undefined {
  if (expr.op === 'binop') {
    const [a, b] = [oneNumber(expr.a, scope), oneNumber(expr.b, scope)];
    if (a === undefined || b === undefined) return undefined;
    const isF32 = typeKey(expr.type) === 'f32';
    if (isF32) {
      return expr.bop === '/' || expr.bop === '%' ? undefined : scalarBin(expr.bop, a, b);
    }
    return foldConstNumber({ ...expr, a: lit(expr.a, a), b: lit(expr.b, b) }, scope);
  }
  if (expr.op !== 'call' || !EXACT_CALLS.has(expr.fn)) return undefined;
  const args = expr.args.map((a) => oneNumber(a, scope));
  if (!args.every((x) => x !== undefined)) return undefined;
  if (expr.fn === 'f64') return args[0];
  return foldConstNumber({ ...expr, args: expr.args.map((a, i) => lit(a, args[i]!)) }, scope);
}

export function oneNumber(expr: Expr, scope: LoweringScope): number | undefined {
  if (expr.op === 'lit') {
    return typeof expr.value === 'number' ? roundedAs(expr, expr.value) : undefined;
  }
  if (expr.op === 'varref' || expr.op === 'constref') return scope.resolveIr(expr.name)?.oneNumber;
  if (expr.op === 'unop') {
    const x = oneNumber(expr.a, scope);
    return x === undefined ? undefined : -x;
  }
  const settled = settledFloat(expr);
  if (settled !== undefined) return settled;
  const value = computed(expr, scope);
  return value !== undefined && roundedAs(expr, value) === value ? value : undefined;
}
