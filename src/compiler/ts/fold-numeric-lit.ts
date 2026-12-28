import type { Expr } from '../../core/ir/nodes.js';
import { isF64 } from '../../core/ir/types.js';
import { mapChildren } from '../../core/ir/visit.js';
import { foldIntLit, intElemOf, wrapInt } from '../../core/passes/opt/expr-utils.js';
import { foldFloatLit } from './lit-fold-float.js';
import {
  holdsConversion,
  isTypedFloatLit,
  typedFloatLit,
  withWrittenValue,
  writtenValueOf,
} from './typed-float-lit.js';

const writtenOf = (lit: Expr & { op: 'lit' }): number => writtenValueOf(lit, Number(lit.value));

export function foldNumericLit(expr: Expr): Expr {
  const folded = foldedLit(expr);
  const pastWords =
    folded.op === 'lit' &&
    isF64(folded.type) &&
    !Number.isFinite(Math.fround(Number(folded.value)));
  return pastWords ? expr : folded;
}

function foldedLit(expr: Expr): Expr {
  const int = intElemOf(expr.type);
  if (expr.op === 'unop' && expr.a.op === 'lit' && typeof expr.a.value === 'number') {
    // Why: a negated u32 has no u32 value to fold to, and the lowering has already refused it.
    if (int === 'u32') return expr;
    const negated: Expr = {
      op: 'lit',
      type: expr.type,
      value: int === 'i32' ? wrapInt(-expr.a.value, 'i32') : -expr.a.value,
    };
    const written = -writtenOf(expr.a);
    return holdsConversion(expr.a)
      ? typedFloatLit(negated, written)
      : withWrittenValue(negated, int === 'i32' ? wrapInt(written, 'i32') : written);
  }
  if (
    expr.op === 'binop' &&
    (expr.bop === '+' ||
      expr.bop === '-' ||
      expr.bop === '*' ||
      expr.bop === '/' ||
      expr.bop === '%')
  ) {
    const a = foldedLit(expr.a);
    const b = foldedLit(expr.b);
    if (
      a.op === 'lit' &&
      b.op === 'lit' &&
      typeof a.value === 'number' &&
      typeof b.value === 'number'
    ) {
      if (int !== undefined) {
        const v = foldIntLit(expr.bop, a.value, b.value, int);
        if (v === undefined) return expr;
        const written = foldIntLit(expr.bop, writtenOf(a), writtenOf(b), int);
        return withWrittenValue({ op: 'lit', type: expr.type, value: v }, written ?? v);
      }
      const typed = isTypedFloatLit(a) || isTypedFloatLit(b);
      const held = typed ? Math.fround : Number;
      const v = foldFloatLit(expr.type, expr.bop, held(a.value), held(b.value));
      if (v === undefined) return expr;
      const lit: Expr = { op: 'lit', type: expr.type, value: held(v) };
      const operands = [writtenOf(a), writtenOf(b)] as const;
      const written = foldFloatLit(expr.type, expr.bop, ...operands) ?? held(v);
      return holdsConversion(a) || holdsConversion(b)
        ? typedFloatLit(lit, written)
        : withWrittenValue(lit, written);
    }
  }
  return expr;
}

export function foldedTree(e: Expr, leaf: (e: Expr) => Expr = (x) => x): Expr {
  return e.op === 'binop' || e.op === 'unop'
    ? foldNumericLit(mapChildren(e, (c) => foldedTree(c, leaf)))
    : leaf(e);
}
