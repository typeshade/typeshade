import { logicalTypeKey as typeKey } from '../../optional.js';
import { SyntaxKind } from 'typescript/ast';
import type { BinaryExpression, Expression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import { boolT, type ShaderType } from '../../../../core/ir/types.js';
import { pair } from '../expression/operand-reads.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { authorTypeText, type LoweringScope } from '../../context.js';
import {
  isOptional,
  isUndefinedLiteral,
  notOf,
  optionalInner,
  optionalAbsence,
  optionalTestOperand,
  presentFlagOf,
  valueOf,
} from '../../optional.js';
import { optionalHelper } from '../../optional/helpers.js';
import { optionalMethodPresence } from '../../tagged/optional-member.js';
import { pushDiag } from './diagnostic.js';
import { isLiteralOne } from '../../abstract-const/literal-one.js';
import { binaryPartsOf, type BinaryParts } from '../expression/binary-parts.js';
import { isFunctionValue } from '../../function-values/registry.js';
import { sameFunction } from '../../function-values/identity/equality.js';
import { inOrder } from '../../function-values/identity/in-order.js';
import { unionAbsence } from '../../union/registry.js';
import { unionAbsentTest } from '../../union/test.js';
import { isPlainWithoutItsState } from './absence-taken.js';
import { bothAbsentOr } from './cleared-equality.js';
import { isLiteralOrOperation } from './always-there.js';
import { unnarrowedReadSentence, anOf } from './sentences.js';
import {
  lowerOptionalOperand,
  narrowedScalarField,
  once,
  readsOnce,
  staleField,
} from './operands.js';

const isEqualityOp = (k: SyntaxKind): boolean =>
  k === SyntaxKind.EqualsEqualsEqualsToken ||
  k === SyntaxKind.EqualsEqualsToken ||
  k === SyntaxKind.ExclamationEqualsEqualsToken ||
  k === SyntaxKind.ExclamationEqualsToken;

const isEqualsOp = (k: SyntaxKind): boolean =>
  k === SyntaxKind.EqualsEqualsEqualsToken || k === SyntaxKind.EqualsEqualsToken;

export function lowerUndefinedTest(
  node: BinaryExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined | 'not-a-test' {
  if (!isEqualityOp(node.operatorToken.kind)) return 'not-a-test';
  const tested = optionalTestOperand(node);
  if (tested === undefined) return 'not-a-test';
  const presence = optionalMethodPresence(tested, sourceFile, scope, diagnostics);
  if (presence !== 'none') {
    if (presence === undefined) return undefined;
    return isEqualsOp(node.operatorToken.kind) ? notOf(presence) : presence;
  }
  const read = lowerOptionalOperand(tested, sourceFile, scope, diagnostics);
  if (read === undefined) return undefined;
  const value = narrowedScalarField(read, tested) ?? staleField(read, tested, sourceFile) ?? read;
  if (unionAbsence(value.type) !== 0)
    return unionAbsentTest(node, value, tested, sourceFile, scope, diagnostics);
  if (!isOptional(value.type)) {
    const literal =
      isUndefinedLiteral(node.left) || isUndefinedLiteral(node.right) ? 'undefined' : 'null';
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `"${tested.getText(sourceFile)}" is ${anOf(authorTypeText(value.type))}, which is always ` +
        `there, so comparing it with ${literal} is never true. Declare it ` +
        `"${authorTypeText(value.type)} | undefined" if it may be absent, or drop the test.`,
    );
    return undefined;
  }
  const k = node.operatorToken.kind;
  const loose = k === SyntaxKind.EqualsEqualsToken || k === SyntaxKind.ExclamationEqualsToken;
  const absent = isUndefinedLiteral(node.left) || isUndefinedLiteral(node.right) ? 1 : 2;
  const mask = optionalAbsence(value.type)!;
  if (loose || mask === absent) {
    const flag = presentFlagOf(value);
    return isEqualsOp(k) ? notOf(flag) : flag;
  }
  const predicate = (v: Expr): Expr => {
    if ((mask & absent) === 0) return { op: 'lit', type: boolT, value: !isEqualsOp(k) };
    const tag: Expr = { op: 'member', type: boolT, base: v, field: 'isNull' };
    const equal: Expr = {
      op: 'logical',
      type: boolT,
      lop: '&&',
      a: notOf(presentFlagOf(v)),
      b: absent === 2 ? tag : notOf(tag),
    };
    return isEqualsOp(k) ? equal : notOf(equal);
  };
  return readsOnce(value)
    ? predicate(value)
    : optionalHelper(`test_${absent}_${isEqualsOp(k) ? 'eq' : 'ne'}`, [value], ([v]) =>
        predicate(v!),
      );
}

export function refuseOptionalOperand(
  parts: BinaryParts,
  left: Expr,
  right: Expr,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const leftOptional = optionalInner(left.type) !== undefined;
  if (!leftOptional && optionalInner(right.type) === undefined) return false;
  const bad = leftOptional ? parts.left : parts.right;
  if (isLiteralOne(bad)) return false;
  pushDiag(
    diagnostics,
    sourceFile,
    bad,
    unnarrowedReadSentence(bad, leftOptional ? left.type : right.type, sourceFile),
  );
  return true;
}

function besideHeld(
  other: Expr,
  otherNode: Expression,
  held: Expr,
  inner: ShaderType,
  heldNode: Expression,
): Expr {
  if (typeKey(other.type) === typeKey(inner)) return other;
  return pair(valueOf(held, inner), other, heldNode, otherNode)[1];
}

const equalValues = (a: Expr, b: Expr): Expr => ({
  op: 'compare',
  type: a.type.kind === 'vec' ? { kind: 'vec', n: a.type.n, elem: 'bool' } : boolT,
  cop: '==',
  a,
  b,
});

type Equal = (a: Expr, b: Expr) => Expr | undefined;

function equalsHeld(
  held: Expr,
  other: Expr,
  negated: boolean,
  readsFlag: boolean,
  equal: Equal,
): Expr | undefined {
  const flag = presentFlagOf(held);
  const inner = optionalInner(held.type)!;
  const same = equal(valueOf(held, inner), other);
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

export function lowerOptionalEquality(
  node: BinaryExpression,
  left: Expr,
  right: Expr,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined | 'not-optional' {
  const functions =
    isFunctionValue(optionalInner(left.type) ?? left.type) &&
    isFunctionValue(optionalInner(right.type) ?? right.type);
  const equal: Equal = functions
    ? (a, b) => sameFunction(node, a, b, sourceFile, scope, diagnostics)
    : equalValues;
  if (optionalInner(left.type) !== undefined && optionalInner(right.type) !== undefined) {
    const alone = (value: Expr, side: Expression): Expr | undefined => {
      if (!isPlainWithoutItsState(side, sourceFile, scope)) return value;
      const held = once(value, side, sourceFile, scope, diagnostics);
      return held && valueOf(held, optionalInner(held.type)!);
    };
    const [a, b] = [alone(left, node.left), alone(right, node.right)];
    if (a === undefined || b === undefined) return undefined;
    if (!isOptional(a.type) && !isOptional(b.type) && typeKey(a.type) === typeKey(b.type)) {
      const same = equal(a, b);
      if (same === undefined || isEqualsOp(node.operatorToken.kind)) return same;
      return same.type.kind === 'vec' ? notVec(same) : notOf(same);
    }
    const isPair =
      readsOnce(left) &&
      readsOnce(right) &&
      typeKey(left.type) === typeKey(right.type) &&
      optionalAbsence(left.type) !== 3;
    if (isPair && isOptional(a.type) !== isOptional(b.type)) {
      const equal = lowerOptionalEquality(node, a, b, sourceFile, scope, diagnostics);
      if (equal === undefined || equal === 'not-optional' || equal.type.kind === 'vec')
        return equal;
      return bothAbsentOr(equal, left, right, !isEqualsOp(node.operatorToken.kind));
    }
    [left, right] = [a, b];
  }
  const lo = optionalInner(left.type);
  const ro = optionalInner(right.type);
  if (lo === undefined && ro === undefined) return 'not-optional';
  if (!isEqualityOp(node.operatorToken.kind)) {
    refuseOptionalOperand(binaryPartsOf(node, sourceFile), left, right, sourceFile, diagnostics);
    return undefined;
  }
  const inner = lo ?? ro!;
  if (!functions && lo === undefined && isPlainWithoutItsState(node.right, sourceFile, scope))
    left = besideHeld(left, node.left, right, inner, node.right);
  if (!functions && ro === undefined && isPlainWithoutItsState(node.left, sourceFile, scope))
    right = besideHeld(right, node.right, left, inner, node.left);
  if (
    !functions &&
    typeKey(inner) !== typeKey(lo === undefined ? left.type : ro === undefined ? right.type : ro!)
  ) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `Type mismatch in compare: ${authorTypeText(left.type)} and ${authorTypeText(right.type)}.`,
    );
    return undefined;
  }
  if (!functions && inner.kind !== 'scalar' && inner.kind !== 'vec' && inner.kind !== 'f64') {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `Cannot ${node.operatorToken.getText(sourceFile)} ${authorTypeText(inner)}: WGSL has no ` +
        `equality on ${anOf(inner.kind === 'struct' ? 'struct' : inner.kind === 'array' ? 'array' : 'matrix')}. Compare the fields, or test the flag alone, "v !== undefined".`,
    );
    return undefined;
  }
  const negated = !isEqualsOp(node.operatorToken.kind);
  if (lo === undefined || ro === undefined) {
    const isHeldLeft = lo !== undefined;
    const readsFlag =
      !isPlainWithoutItsState(isHeldLeft ? node.left : node.right, sourceFile, scope) ||
      isLiteralOrOperation(isHeldLeft ? node.right : node.left);
    const late = functions && !scope.canHoist() && scope.runsCode(left);
    if (late || scope.runsCode(right) || (!isHeldLeft && scope.runsCode(left))) {
      const same = (a: Expr, b: Expr): Expr | undefined =>
        isHeldLeft
          ? equalsHeld(a, b, negated, readsFlag, equal)
          : equalsHeld(b, a, negated, readsFlag, equal);
      if (functions) return inOrder([left, right], scope, same);
      return optionalHelper(
        `${readsFlag ? 'held' : 'value'}_${isHeldLeft ? 'left' : 'right'}_${negated ? 'ne' : 'eq'}`,
        [left, right],
        ([a, b]) => same(a!, b!)!,
      );
    }
    const held = once(
      isHeldLeft ? left : right,
      isHeldLeft ? node.left : node.right,
      sourceFile,
      scope,
      diagnostics,
    );
    return held && equalsHeld(held, isHeldLeft ? right : left, negated, readsFlag, equal);
  }
  const strict =
    node.operatorToken.kind === SyntaxKind.EqualsEqualsEqualsToken ||
    node.operatorToken.kind === SyntaxKind.ExclamationEqualsEqualsToken;
  if (scope.runsCode(right) || (functions && !scope.canHoist() && scope.runsCode(left))) {
    const same = (a: Expr, b: Expr): Expr | undefined =>
      equalOptionals(a, b, strict, negated, equal);
    if (functions) return inOrder([left, right], scope, same);
    return optionalHelper(
      `both_${strict ? 'strict' : 'loose'}_${negated ? 'ne' : 'eq'}`,
      [left, right],
      ([a, b]) => same(a!, b!)!,
    );
  }
  const l = once(left, node.left, sourceFile, scope, diagnostics);
  const r = once(right, node.right, sourceFile, scope, diagnostics);
  return l && r && equalOptionals(l, r, strict, negated, equal);
}

function equalOptionals(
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

const notVec = (m: Expr): Expr => {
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
