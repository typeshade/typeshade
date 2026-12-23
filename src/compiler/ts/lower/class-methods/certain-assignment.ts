import { SyntaxKind } from 'typescript/ast';
import type { Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isBlock,
  isCaseBlock,
  isConditionalExpression,
  isExpressionStatement,
  isFunctionLike,
  isIfStatement,
  isIterationStatement,
  isPropertyAccessExpression,
  isReturnStatement,
} from 'typescript/ast/is';

const SHORT_CIRCUITS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.AmpersandAmpersandToken,
  SyntaxKind.BarBarToken,
  SyntaxKind.QuestionQuestionToken,
  SyntaxKind.AmpersandAmpersandEqualsToken,
  SyntaxKind.BarBarEqualsToken,
  SyntaxKind.QuestionQuestionEqualsToken,
]);

export const isSkippable = (n: Node): boolean =>
  isIfStatement(n) ||
  isIterationStatement(n, false) ||
  isCaseBlock(n) ||
  isConditionalExpression(n) ||
  isFunctionLike(n) ||
  (isBinaryExpression(n) && SHORT_CIRCUITS.has(n.operatorToken.kind));

export function assignedField(n: Node): string | undefined {
  if (!isExpressionStatement(n) || !isBinaryExpression(n.expression)) return undefined;
  const { left, operatorToken } = n.expression;
  return operatorToken.kind === SyntaxKind.EqualsToken &&
    isPropertyAccessExpression(left) &&
    left.expression.kind === SyntaxKind.ThisKeyword
    ? left.name.text
    : undefined;
}

export function returnsEarly(body: Node): boolean {
  if (!isBlock(body)) return false;
  const last = body.statements.at(-1);
  let isEarly = false;
  const visit = (n: Node): void => {
    if (isFunctionLike(n) || n === last) {
      if (n === last && !isReturnStatement(n)) n.forEachChild(visit);
      return;
    }
    if (isReturnStatement(n)) isEarly = true;
    n.forEachChild(visit);
  };
  body.forEachChild(visit);
  return isEarly;
}
