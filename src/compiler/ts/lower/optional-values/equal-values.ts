import type { Expression } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import { boolT } from '../../../../core/ir/types.js';
import { notOf, optionalAbsence, optionalInner, presentFlagOf, valueOf } from '../../optional.js';
import { takenAlone } from './taken-alone.js';

export const equalValues = (a: Expr, b: Expr): Expr => ({
  op: 'compare',
  type: a.type.kind === 'vec' ? { kind: 'vec', n: a.type.n, elem: 'bool' } : boolT,
  cop: '==',
  a,
  b,
});

export type Equal = (a: Expr, b: Expr) => Expr | undefined;

export function equalsHeld(
  held: Expr,
  other: Expr,
  negated: boolean,
  readsFlag: boolean,
  equal: Equal,
  heldNode?: Expression,
): Expr | undefined {
  const flag = presentFlagOf(held);
  const inner = optionalInner(held.type)!;
  const value = valueOf(held, inner);
  if (!readsFlag && heldNode !== undefined) takenAlone(value, heldNode);
  const same = equal(value, other);
  if (same === undefined) return undefined;
  if (!readsFlag) return !negated ? same : inner.kind === 'vec' ? notVec(same) : notOf(same);
  if (inner.kind !== 'vec') {
    const both: Expr = { op: 'logical', type: boolT, lop: '&&', a: flag, b: same };
    return negated ? notOf(both) : both;
  }
  const no: Expr = { op: 'lit', type: boolT, value: false };
  const falses: Expr = {
    op: 'construct',
    type: same.type,
    args: Array.from({ length: inner.n }, () => no),
  };
  const picked: Expr = {
    op: 'select',
    type: same.type,
    cond: flag,
    ifTrue: same,
    ifFalse: falses,
  };
  return negated ? notVec(picked) : picked;
}

export function equalOptionals(
  l: Expr,
  r: Expr,
  strict: boolean,
  negated: boolean,
  equal: Equal,
): Expr | undefined {
  const inner = optionalInner(l.type)!;
  const sameValue = equal(valueOf(l, inner), valueOf(r, optionalInner(r.type)!));
  if (sameValue === undefined) return undefined;
  let both: Expr;
  const flags: Expr = {
    op: 'compare',
    type: boolT,
    cop: '==',
    a: presentFlagOf(l),
    b: presentFlagOf(r),
  };
  let absentEqual: Expr = notOf(presentFlagOf(l));
  if (strict && (optionalAbsence(l.type) !== 1 || optionalAbsence(r.type) !== 1)) {
    const tag = (v: Expr): Expr =>
      optionalAbsence(v.type) === 3
        ? { op: 'member', type: boolT, base: v, field: 'isNull' }
        : { op: 'lit', type: boolT, value: optionalAbsence(v.type) === 2 };
    absentEqual = {
      op: 'logical',
      type: boolT,
      lop: '&&',
      a: absentEqual,
      b: { op: 'compare', type: boolT, cop: '==', a: tag(l), b: tag(r) },
    };
  }
  if (inner.kind === 'vec') {
    const all: Expr = { op: 'call', type: boolT, fn: 'all', args: [sameValue] };
    both = {
      op: 'logical',
      type: boolT,
      lop: '&&',
      a: flags,
      b:
        strict && (optionalAbsence(l.type) !== 1 || optionalAbsence(r.type) !== 1)
          ? {
              op: 'select',
              type: boolT,
              cond: presentFlagOf(l),
              ifTrue: all,
              ifFalse: absentEqual,
            }
          : { op: 'logical', type: boolT, lop: '||', a: absentEqual, b: all },
    };
  } else {
    both = {
      op: 'logical',
      type: boolT,
      lop: '&&',
      a: flags,
      b:
        strict && (optionalAbsence(l.type) !== 1 || optionalAbsence(r.type) !== 1)
          ? {
              op: 'select',
              type: boolT,
              cond: presentFlagOf(l),
              ifTrue: sameValue,
              ifFalse: absentEqual,
            }
          : { op: 'logical', type: boolT, lop: '||', a: absentEqual, b: sameValue },
    };
  }
  return negated ? notOf(both) : both;
}

export const notVec = (m: Expr): Expr => {
  const t = m.type as { kind: 'vec'; n: 2 | 3 | 4 };
  const no: Expr = { op: 'lit', type: boolT, value: false };
  return {
    op: 'compare',
    type: m.type,
    cop: '==',
    a: m,
    b: { op: 'construct', type: m.type, args: Array.from({ length: t.n }, () => no) },
  };
};
