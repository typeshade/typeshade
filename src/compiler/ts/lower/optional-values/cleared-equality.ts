import { SyntaxKind } from 'typescript/ast';
import type { BinaryExpression, Expression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import { boolT } from '../../../../core/ir/types.js';
import type { LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import {
  isOptional,
  logicalTypeKey,
  optionalAbsence,
  notOf,
  presentFlagOf,
} from '../../optional.js';
import { optionalHelper } from '../../optional/helpers.js';
import { isEqualityOperator } from '../expression/operators.js';
import { peeking } from '../peek.js';
import { hasKnownState } from './known-state.js';
import { isCertainlyThere } from './certain-value.js';
import { mayTakeAbsent } from './asks.js';
import { lowerOptionalOperand, readsOnce, staleField } from './operands.js';

const isUnequal = (node: BinaryExpression): boolean =>
  node.operatorToken.kind === SyntaxKind.ExclamationEqualsToken ||
  node.operatorToken.kind === SyntaxKind.ExclamationEqualsEqualsToken;

function whereThere(flag: Expr, equal: Expr, unequal: boolean): Expr {
  if (equal.type.kind === 'vec') {
    const other: Expr = { op: 'lit', type: boolT, value: unequal };
    return {
      op: 'select',
      type: equal.type,
      cond: flag,
      ifTrue: equal,
      ifFalse: {
        op: 'construct',
        type: equal.type,
        args: Array.from({ length: equal.type.n }, () => other),
      },
    };
  }
  return unequal
    ? { op: 'logical', type: boolT, lop: '||', a: notOf(flag), b: equal }
    : { op: 'logical', type: boolT, lop: '&&', a: flag, b: equal };
}

function orBothAbsent(
  node: BinaryExpression,
  holders: readonly (Expr | undefined)[],
  lower: () => Expr | undefined,
  scope: LoweringScope,
): Expr | undefined | 'ordinary' {
  const [a, b] = holders;
  if (a === undefined || b === undefined || !readsOnce(a) || !readsOnce(b)) return 'ordinary';
  if (logicalTypeKey(a.type) !== logicalTypeKey(b.type) || optionalAbsence(a.type) === 3)
    return 'ordinary';
  const equal = lower();
  if (equal === undefined || equal.type.kind === 'vec' || scope.runsCode(equal)) return equal;
  return bothAbsentOr(equal, a, b, isUnequal(node));
}

export function bothAbsentOr(equal: Expr, a: Expr, b: Expr, unequal: boolean): Expr {
  const [fa, fb] = [presentFlagOf(a), presentFlagOf(b)];
  return unequal
    ? {
        op: 'logical',
        type: boolT,
        lop: '&&',
        a: equal,
        b: { op: 'logical', type: boolT, lop: '||', a: fa, b: fb },
      }
    : {
        op: 'logical',
        type: boolT,
        lop: '||',
        a: equal,
        b: { op: 'logical', type: boolT, lop: '&&', a: notOf(fa), b: notOf(fb) },
      };
}

export function lowerClearedEquality(
  node: BinaryExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined | 'ordinary' {
  if (!isEqualityOperator(node.operatorToken.kind)) return 'ordinary';
  const read = (side: Expression): Expr | undefined =>
    peeking(scope, (unsaid) => lowerOptionalOperand(side, sourceFile, scope, unsaid));
  const holderOf = (
    side: Expression,
  ): { readonly value: Expr; readonly holder: Expr } | undefined => {
    if (scope.chainAlias(side) !== undefined || !mayTakeAbsent(side, sourceFile)) return undefined;
    const value = read(side);
    const holder = value && staleField(value, side, sourceFile);
    return value === undefined || holder === undefined ? undefined : { value, holder };
  };
  const left = holderOf(node.left);
  const right = holderOf(node.right);
  if (left === undefined && right === undefined) return 'ordinary';
  const lower = (): Expr | undefined =>
    scope.lower.expression(node, sourceFile, scope, diagnostics);
  const lowerOrdinary = (): Expr | undefined =>
    scope.withChainAlias(
      left === undefined ? node.right : node.left,
      () => (left ?? right)!.value,
      lower,
    );
  const otherSide = left === undefined ? node.left : node.right;
  const other = read(otherSide);
  if (
    (left !== undefined && right !== undefined) ||
    (other !== undefined && isOptional(other.type))
  ) {
    if (!mayTakeAbsent(otherSide, sourceFile)) return 'ordinary';
    if (![node.left, node.right].every((side) => hasKnownState(side, sourceFile, scope))) {
      const flags = [left?.holder ?? other, right?.holder ?? other];
      return orBothAbsent(node, flags, lowerOrdinary, scope);
    }
    const withRight = (): Expr | undefined =>
      right === undefined ? lower() : scope.withChainAlias(node.right, () => right.holder, lower);
    return left === undefined
      ? withRight()
      : scope.withChainAlias(node.left, () => left.holder, withRight);
  }
  if (!isCertainlyThere(otherSide, sourceFile)) return 'ordinary';
  const { value, holder } = (left ?? right)!;
  const equal = scope.withChainAlias(
    left === undefined ? node.right : node.left,
    () => value,
    lower,
  );
  if (equal === undefined) return undefined;
  const flag = presentFlagOf(holder);
  const unequal = isUnequal(node);
  if (!scope.runsCode(equal)) return whereThere(flag, equal, unequal);
  const name = `where_there_${unequal ? 'ne' : 'eq'}`;
  return left === undefined
    ? optionalHelper(`${name}_after`, [equal, flag], ([e, f]) => whereThere(f!, e!, unequal))
    : optionalHelper(name, [flag, equal], ([f, e]) => whereThere(f!, e!, unequal));
}
