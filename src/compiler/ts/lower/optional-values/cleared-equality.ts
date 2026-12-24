import { SyntaxKind } from 'typescript/ast';
import type { BinaryExpression, Expression, SourceFile } from 'typescript/ast';
import { isBinaryExpression } from 'typescript/ast/is';
import type { Expr } from '../../../../core/ir/nodes.js';
import { boolT, type ShaderType } from '../../../../core/ir/types.js';
import { authorTypeText, type LoweringScope } from '../../context.js';
import { TS_CODES } from '../../codes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import {
  isOptional,
  optionalHolding,
  optionalInner,
  notOf,
  presentFlagOf,
} from '../../optional.js';
import { optionalHelper } from '../../optional/helpers.js';
import { underAssertions } from '../../narrowing/absent-sources.js';
import { isEqualityOperator } from '../expression/operators.js';
import { peeking } from '../peek.js';
import { pushDiag } from './diagnostic.js';
import { takesFromPlainPlace } from './absence-taken.js';
import { mayHaveLostItsFlag } from './lost-flag.js';
import { mayTakeAbsent } from './asks.js';
import { lowerOptionalOperand, staleField } from './operands.js';

const isUnequal = (node: BinaryExpression): boolean =>
  node.operatorToken.kind === SyntaxKind.ExclamationEqualsToken ||
  node.operatorToken.kind === SyntaxKind.ExclamationEqualsEqualsToken;

const isDecidedChoice = (node: Expression): boolean => {
  const e = underAssertions(node);
  return isBinaryExpression(e) && e.operatorToken.kind === SyntaxKind.QuestionQuestionToken;
};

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

function lostSideOf(
  node: BinaryExpression,
  read: (side: Expression) => Expr | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
): Expression | undefined {
  const sides = [node.left, node.right];
  if (sides.some((side) => scope.chainAlias(side) !== undefined)) return undefined;
  if (!sides.some((side) => mayTakeAbsent(side, sourceFile))) return undefined;
  const types = sides.map((side) => read(side)?.type);
  if (!sides.some((side, i) => isOptional(types[i]) || holdsFlag(side, read(side), sourceFile)))
    return undefined;
  return sides.find((side, i) => {
    if (types[i] === undefined) return false;
    if (takesFromPlainPlace(side, sourceFile, scope)) return true;
    if (isOptional(types[i]) || holdsFlag(side, read(side), sourceFile)) return false;
    const value = read(side)!;
    if (optionalHolding(value) !== undefined) return false;
    return !isDecidedChoice(side) && mayHaveLostItsFlag(side, sourceFile);
  });
}

const holdsFlag = (side: Expression, value: Expr | undefined, sourceFile: SourceFile): boolean =>
  value !== undefined && staleField(value, side, sourceFile) !== undefined;

function refuseLostState(
  side: Expression,
  type: ShaderType,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const written = `${authorTypeText(optionalInner(type) ?? type)} | undefined`;
  pushDiag(
    diagnostics,
    sourceFile,
    side,
    `"${side.getText(sourceFile)}" may hold a value that a call has cleared, and nothing here says ` +
      `whether it is there. That is not supported yet: declare each name that takes the value ` +
      `with its type, "${written}", and compare that name.`,
    TS_CODES.UNSUPPORTED,
  );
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
  const lost = lostSideOf(node, read, sourceFile, scope);
  if (lost !== undefined) {
    refuseLostState(lost, read(lost)!.type, sourceFile, diagnostics);
    return undefined;
  }
  const left = holderOf(node.left);
  const right = holderOf(node.right);
  if (left === undefined && right === undefined) return 'ordinary';
  const lower = (): Expr | undefined =>
    scope.lower.expression(node, sourceFile, scope, diagnostics);
  const other = read(left === undefined ? node.left : node.right);
  if (
    (left !== undefined && right !== undefined) ||
    (other !== undefined && isOptional(other.type))
  ) {
    const withRight = (): Expr | undefined =>
      right === undefined ? lower() : scope.withChainAlias(node.right, () => right.holder, lower);
    return left === undefined
      ? withRight()
      : scope.withChainAlias(node.left, () => left.holder, withRight);
  }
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
