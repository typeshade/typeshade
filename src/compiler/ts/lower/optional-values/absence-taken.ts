import { SyntaxKind } from 'typescript/ast';
import type { Expression, SourceFile } from 'typescript/ast';
import {
  isBinaryExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isIdentifier,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import type { LoweringScope } from '../../context.js';
import { underAssertions } from '../../narrowing/absent-sources.js';
import { isAbsentOnlyByClearing } from './cleared-chain.js';
import { writtenSide } from '../../function-values/identity/written-side.js';
import { keepsAbsent } from '../../binding-model.js';
import { absentLiteral, isOptional, optionalAbsence, type Absence } from '../../optional.js';
import { peeking } from '../peek.js';
import { mayTakeAbsent } from './asks.js';
import { functionStateOf } from './function-state.js';
import { lowerOptionalOperand, staleField } from './operands.js';

const ANY_ABSENCE = 3;

const hasOptionalLink = (node: Expression): boolean => {
  let at = node;
  while (isPropertyAccessExpression(at) || isElementAccessExpression(at)) {
    if (at.questionDotToken !== undefined) return true;
    at = at.expression;
  }
  return false;
};

function maskOf(node: Expression, sourceFile: SourceFile, scope: LoweringScope): number {
  const e = underAssertions(node);
  const literal = absentLiteral(e);
  if (literal !== undefined) return literal;
  if (isConditionalExpression(e))
    return maskOf(e.whenTrue, sourceFile, scope) | maskOf(e.whenFalse, sourceFile, scope);
  if (isBinaryExpression(e) && e.operatorToken.kind === SyntaxKind.QuestionQuestionToken)
    return maskOf(e.right, sourceFile, scope);
  const read = peeking(scope, (unsaid) => lowerOptionalOperand(e, sourceFile, scope, unsaid));
  const isCleared = mayTakeAbsent(e, sourceFile);
  if (read === undefined) return isCleared ? ANY_ABSENCE : 0;
  const own = optionalAbsence(read.type) ?? 0;
  if (!isCleared) return own || functionStateOf(read);
  if (hasOptionalLink(e)) return own | 1;
  const isPlace = isIdentifier(e) || isPropertyAccessExpression(e);
  const holder = isPlace ? staleField(read, e, sourceFile) : undefined;
  return own | (optionalAbsence(holder?.type) ?? (own === 0 ? ANY_ABSENCE : 0));
}

export const absenceTaken = (
  nodes: readonly Expression[],
  sourceFile: SourceFile,
  scope: LoweringScope,
): Absence =>
  (nodes.reduce<number>((mask, n) => mask | maskOf(n, sourceFile, scope), 0) || 1) as Absence;

export function takesFromPlainPlace(
  node: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): boolean {
  const e = underAssertions(node);
  if (isConditionalExpression(e))
    return (
      takesFromPlainPlace(e.whenTrue, sourceFile, scope) ||
      takesFromPlainPlace(e.whenFalse, sourceFile, scope)
    );
  if (isBinaryExpression(e) && e.operatorToken.kind === SyntaxKind.QuestionQuestionToken)
    return takesFromPlainPlace(e.right, sourceFile, scope);
  const isPlace = isIdentifier(e) || isPropertyAccessExpression(e);
  if (!isPlace || hasOptionalLink(e) || !mayTakeAbsent(e, sourceFile)) return false;
  const read = peeking(scope, (unsaid) => lowerOptionalOperand(e, sourceFile, scope, unsaid));
  if (read === undefined || optionalAbsence(read.type) !== undefined) return false;
  return staleField(read, e, sourceFile) === undefined;
}

export function isPlainWithoutItsState(
  node: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): boolean {
  const isPlain = (at: Expression): boolean => {
    const e = underAssertions(at);
    if (absentLiteral(e) !== undefined) return false;
    if (isConditionalExpression(e)) return isPlain(e.whenTrue) && isPlain(e.whenFalse);
    if (isBinaryExpression(e) && e.operatorToken.kind === SyntaxKind.QuestionQuestionToken)
      return isPlain(e.right);
    if (writtenSide(e, sourceFile, scope) !== undefined) return true;
    const name = isIdentifier(e) ? scope.resolve(e.text) : undefined;
    if (name !== undefined && keepsAbsent(name)) return true;
    const isWhole = e === underAssertions(node);
    const read = peeking(scope, (unsaid) =>
      isWhole
        ? lowerOptionalOperand(e, sourceFile, scope, unsaid)
        : scope.lower.expression(e, sourceFile, scope, unsaid),
    );
    return read !== undefined && (!isOptional(read.type) || isAbsentOnlyByClearing(read));
  };
  return isPlain(node);
}
