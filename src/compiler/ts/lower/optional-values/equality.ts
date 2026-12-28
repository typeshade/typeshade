import { logicalTypeKey as typeKey } from '../../optional.js';
import { SyntaxKind } from 'typescript/ast';
import type { BinaryExpression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import { boolT, type ShaderType } from '../../../../core/ir/types.js';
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
import { afterOperands } from '../../union/ordered-operands.js';
import { optionalMethodPresence } from '../../tagged/optional-member.js';
import { pushDiag } from './diagnostic.js';
import { isLiteralOne } from '../../abstract-const/literal-one.js';
import { binaryPartsOf, type BinaryParts } from '../expression/binary-parts.js';
import { unionAbsence } from '../../union/registry.js';
import { unionAbsentTest } from '../../union/test.js';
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

export function lowerOptionalEquality(
  node: BinaryExpression,
  left: Expr,
  right: Expr,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined | 'not-optional' {
  const lo = optionalInner(left.type);
  const ro = optionalInner(right.type);
  if (lo === undefined && ro === undefined) return 'not-optional';
  if (!isEqualityOp(node.operatorToken.kind)) {
    refuseOptionalOperand(binaryPartsOf(node, sourceFile), left, right, sourceFile, diagnostics);
    return undefined;
  }
  const inner = lo ?? ro!;
  if (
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
  if (inner.kind !== 'scalar' && inner.kind !== 'vec' && inner.kind !== 'f64') {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `Cannot ${node.operatorToken.getText(sourceFile)} ${authorTypeText(inner)}: WGSL has no ` +
        `equality on ${anOf(inner.kind === 'struct' ? 'struct' : inner.kind === 'array' ? 'array' : 'matrix')}. Compare the fields, or test the flag alone, "v !== undefined".`,
    );
    return undefined;
  }
  const l = lo !== undefined ? once(left, node.left, sourceFile, scope, diagnostics) : left;
  const r = ro !== undefined ? once(right, node.right, sourceFile, scope, diagnostics) : right;
  if (l === undefined || r === undefined) return undefined;
  const compared = (x: Expr, y: Expr): Expr => comparedOptionals(node, x, y, inner);
  const runsRight = scope.runsCode(right);
  const runsLeft = lo === undefined && scope.runsCode(left);
  if (!runsRight && !runsLeft) return compared(l, r);
  if (!scope.canHoist()) {
    const k = node.operatorToken.kind;
    const loose = k === SyntaxKind.EqualsEqualsToken || k === SyntaxKind.ExclamationEqualsToken;
    const operation = `${isEqualsOp(k) ? 'eq' : 'ne'}_${loose ? 'loose' : 'strict'}`;
    return optionalHelper(operation, [l, r], ([x, y]) => compared(x!, y!));
  }
  return afterOperands(
    compared(l, r),
    [
      { node: node.left, value: l, moved: l !== left },
      ...(runsRight ? [{ node: node.right, value: r, moved: r !== right }] : []),
    ],
    scope,
  );
}

function comparedOptionals(node: BinaryExpression, l: Expr, r: Expr, inner: ShaderType): Expr {
  const lo = optionalInner(l.type);
  const ro = optionalInner(r.type);
  const negated = !isEqualsOp(node.operatorToken.kind);
  const lv = lo !== undefined ? valueOf(l, inner) : l;
  const rv = ro !== undefined ? valueOf(r, inner) : r;
  const sameValue: Expr =
    inner.kind === 'vec'
      ? { op: 'compare', type: { kind: 'vec', n: inner.n, elem: 'bool' }, cop: '==', a: lv, b: rv }
      : { op: 'compare', type: boolT, cop: '==', a: lv, b: rv };
  let both: Expr;
  if (lo !== undefined && ro !== undefined) {
    const flags: Expr = {
      op: 'compare',
      type: boolT,
      cop: '==',
      a: presentFlagOf(l),
      b: presentFlagOf(r),
    };
    let absentEqual: Expr = notOf(presentFlagOf(l));
    const strict =
      node.operatorToken.kind === SyntaxKind.EqualsEqualsEqualsToken ||
      node.operatorToken.kind === SyntaxKind.ExclamationEqualsEqualsToken;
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
  } else {
    const flag = presentFlagOf(lo !== undefined ? l : r);
    if (inner.kind === 'vec') {
      const no: Expr = { op: 'lit', type: boolT, value: false };
      const falses: Expr = {
        op: 'construct',
        type: { kind: 'vec', n: inner.n, elem: 'bool' },
        args: Array.from({ length: inner.n }, () => no),
      };
      const picked: Expr = {
        op: 'select',
        type: falses.type,
        cond: flag,
        ifTrue: sameValue,
        ifFalse: falses,
      };
      return negated ? notVec(picked) : picked;
    }
    both = { op: 'logical', type: boolT, lop: '&&', a: flag, b: sameValue };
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
