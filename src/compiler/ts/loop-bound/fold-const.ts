import type { Expr } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import { BUILTINS, TYPED_BIT_BUILTINS, bitBuiltin } from '../../../core/cpu-runtime.js';
import { OUTSIDE_DOMAIN } from '../../../core/builtin-domain.js';
import { isConstEvaluableMathFn } from '../math-alias.js';
import { foldIntLit, intElemOf, wrapInt } from '../../../core/passes/opt/expr-utils.js';
import { castOf } from '../../../core/ir/cast-of.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import { writtenNumber } from '../settled-written.js';

export function foldConstNumber(expr: Expr, scope: LoweringScope): number | undefined {
  if (expr.op === 'lit' && typeof expr.value === 'number') return expr.value;
  const written = writtenNumber(expr);
  if (written !== undefined && Number.isFinite(written)) return written;
  if (expr.op === 'unop') {
    const x = foldConstNumber(expr.a, scope);
    if (x === undefined) return undefined;
    const int = intElemOf(expr.type);
    return int === undefined ? -x : wrapInt(-x, int);
  }
  if (expr.op === 'constref') {
    const b = scope.resolveIr(expr.name);
    if (b && typeof b.constValue === 'number') return b.constValue;
    return undefined;
  }
  if (expr.op === 'varref' || expr.op === 'param') {
    const b = scope.resolveIr(expr.name);
    if (b && !b.mutable && typeof b.constValue === 'number') return b.constValue;
    return undefined;
  }
  if (expr.op === 'binop') {
    const a = foldConstNumber(expr.a, scope);
    const b = foldConstNumber(expr.b, scope);
    if (a === undefined || b === undefined) return undefined;
    const int = intElemOf(expr.type);
    if (int !== undefined) return foldIntLit(expr.bop, a, b, int);
    switch (expr.bop) {
      case '+':
        return a + b;
      case '-':
        return a - b;
      case '*':
        return a * b;
      case '/':
        return b === 0 ? undefined : a / b;
      case '%':
        return b === 0 ? undefined : a % b;
      case '<<':
      case '>>':
      case '&':
      case '|':
      case '^': {
        if (!Number.isInteger(a) || !Number.isInteger(b)) return undefined;
        if ((expr.bop === '<<' || expr.bop === '>>') && (b < 0 || b > 31)) return undefined;
        switch (expr.bop) {
          case '<<':
            return a << b;
          case '>>':
            return a >> b;
          case '&':
            return a & b;
          case '|':
            return a | b;
          default:
            return a ^ b;
        }
      }
      default:
        return undefined;
    }
  }
  if (expr.op === 'call' && expr.fn === '~' && expr.declRef === undefined && expr.args[0]) {
    const int = intElemOf(expr.type);
    const x = foldConstNumber(expr.args[0], scope);
    return int === undefined || x === undefined || !Number.isInteger(x)
      ? undefined
      : wrapInt(~x, int);
  }
  const cast = castOf(expr);
  if (cast !== undefined && expr.op === 'call' && expr.args[0]) {
    const x = foldConstNumber(expr.args[0], scope);
    if (x === undefined) return undefined;
    if (cast === 'f64') return typeKey(expr.args[0].type) === 'f32' ? Math.fround(x) : x;
    return cast === 'f32' ? x : wrapInt(Math.trunc(x), cast);
  }
  if (expr.op === 'call' && expr.declRef === undefined && isConstEvaluableMathFn(expr.fn)) {
    const f = BUILTINS[expr.fn];
    if (!f) return undefined;
    const args: number[] = [];
    for (const a of expr.args) {
      const x = foldConstNumber(a, scope);
      if (x === undefined) return undefined;
      args.push(x);
    }
    const outside = (xs: number[]): boolean => OUTSIDE_DOMAIN[expr.fn]?.(xs[0]!, xs[1]!) === true;
    if (outside(args) && outside(args.map(Math.fround))) return undefined;
    const v = TYPED_BIT_BUILTINS.has(expr.fn)
      ? bitBuiltin(expr.fn, args, intElemOf(expr.args[0]!.type) ?? 'u32')
      : f(...args);
    if (typeof v !== 'number' || !Number.isFinite(v)) return undefined;
    const int = intElemOf(expr.type);
    return int === undefined ? v : wrapInt(v, int);
  }
  return undefined;
}

export function foldConstBool(expr: Expr, scope: LoweringScope): boolean | undefined {
  if (expr.op === 'lit' && typeof expr.value === 'boolean') return expr.value;
  if (expr.op === 'varref' || expr.op === 'param') {
    const b = scope.resolveIr(expr.name);
    if (b && !b.mutable && typeof b.constValue === 'boolean') return b.constValue;
  }
  return undefined;
}

export function foldConstValue(
  expr: Expr,
  scope: LoweringScope,
  holdsInF32 = false,
): number | boolean | undefined {
  const n = foldConstNumber(expr, scope);
  if (n !== undefined) return holdsInF32 && !Number.isFinite(Math.fround(n)) ? undefined : n;
  return foldConstBool(expr, scope);
}
