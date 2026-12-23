import type { Expr } from '../../core/ir/nodes.js';
import { mapChildren } from '../../core/ir/visit.js';
import { foldIntLit, intElemOf, wrapInt } from '../../core/passes/opt/expr-utils.js';
import { foldFloatLit } from './lit-fold-float.js';
import {
  isTypedFloatLit,
  typedFloatLit,
  withWrittenValue,
  writtenValueOf,
} from './typed-float-lit.js';

export function foldNumericLit(expr: Expr): Expr {
  const int = intElemOf(expr.type);
  if (expr.op === 'unop' && expr.a.op === 'lit' && typeof expr.a.value === 'number') {
    // Why: a negated u32 has no u32 value to fold to, and the lowering has already refused it.
    if (int === 'u32') return expr;
    const negated: Expr = {
      op: 'lit',
      type: expr.type,
      value: int === 'i32' ? wrapInt(-expr.a.value, 'i32') : -expr.a.value,
    };
    return isTypedFloatLit(expr.a)
      ? typedFloatLit(negated, -writtenValueOf(expr.a, expr.a.value))
      : negated;
  }
  if (
    expr.op === 'binop' &&
    (expr.bop === '+' ||
      expr.bop === '-' ||
      expr.bop === '*' ||
      expr.bop === '/' ||
      expr.bop === '%')
  ) {
    const a = foldNumericLit(expr.a);
    const b = foldNumericLit(expr.b);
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
      const typed = isTypedFloatLit(a) || isTypedFloatLit(b);
      const held = typed ? Math.fround : Number;
      const v = foldFloatLit(expr.type, expr.bop, held(a.value), held(b.value));
      if (v === undefined) return expr;
      const lit: Expr = { op: 'lit', type: expr.type, value: held(v) };
      const operands = [writtenValueOf(a, a.value), writtenValueOf(b, b.value)] as const;
      const written = foldFloatLit(expr.type, expr.bop, ...operands) ?? held(v);
      return typed ? typedFloatLit(lit, written) : withWrittenValue(lit, written);
    }
  }
  return expr;
}

export function foldedTree(e: Expr, leaf: (e: Expr) => Expr = (x) => x): Expr {
  return e.op === 'binop' || e.op === 'unop'
    ? foldNumericLit(mapChildren(e, (c) => foldedTree(c, leaf)))
    : leaf(e);
}
