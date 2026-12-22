import type { Expr } from '../../core/ir/nodes.js';
import { isF64 } from '../../core/ir/types.js';
import { foldIntLit, intElemOf, wrapInt } from '../../core/passes/opt/expr-utils.js';
import { foldFloatLit } from './lit-fold-float.js';

export function foldNumericLit(expr: Expr): Expr {
  const folded = foldInDoubles(expr);
  return pairOverflows(folded) ? expr : folded;
}

function pairOverflows(e: Expr): boolean {
  return (
    e.op === 'lit' &&
    isF64(e.type) &&
    typeof e.value === 'number' &&
    !Number.isFinite(Math.fround(e.value))
  );
}

function foldInDoubles(expr: Expr): Expr {
  const int = intElemOf(expr.type);
  if (expr.op === 'unop' && expr.a.op === 'lit' && typeof expr.a.value === 'number') {
    // Why: a negated u32 has no u32 value to fold to, and the lowering has already refused it.
    if (int === 'u32') return expr;
    return {
      op: 'lit',
      type: expr.type,
      value: int === 'i32' ? wrapInt(-expr.a.value, 'i32') : -expr.a.value,
    };
  }
  if (
    expr.op === 'binop' &&
    (expr.bop === '+' ||
      expr.bop === '-' ||
      expr.bop === '*' ||
      expr.bop === '/' ||
      expr.bop === '%')
  ) {
    const a = foldInDoubles(expr.a);
    const b = foldInDoubles(expr.b);
    if (
      a.op === 'lit' &&
      b.op === 'lit' &&
      typeof a.value === 'number' &&
      typeof b.value === 'number'
    ) {
      if (int !== undefined) {
        const v = foldIntLit(expr.bop, a.value, b.value, int);
        return v === undefined ? expr : { op: 'lit', type: expr.type, value: v };
      }
      const v = foldFloatLit(expr.type, expr.bop, a.value, b.value);
      if (v !== undefined) return { op: 'lit', type: expr.type, value: v };
    }
  }
  return expr;
}
