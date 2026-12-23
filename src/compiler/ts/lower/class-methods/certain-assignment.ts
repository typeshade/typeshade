import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type { Expression, Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isBlock,
  isCaseBlock,
  isConditionalExpression,
  isExpressionStatement,
  isFunctionLike,
  isIdentifier,
  isIfStatement,
  isIterationStatement,
  isPropertyAccessExpression,
  isReturnStatement,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { declarationOf } from '../closures.js';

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

function isConstantThis(e: Expression): boolean {
  if (e.kind === SyntaxKind.ThisKeyword) return true;
  const decl = isIdentifier(e) ? declarationOf(e) : undefined;
  return (
    decl !== undefined &&
    isVariableDeclaration(decl) &&
    (decl.parent.flags & NodeFlags.Const) !== 0 &&
    decl.initializer?.kind === SyntaxKind.ThisKeyword
  );
}

export function assignedField(n: Node): string | undefined {
  if (!isExpressionStatement(n) || !isBinaryExpression(n.expression)) return undefined;
  const { left, operatorToken } = n.expression;
  return operatorToken.kind === SyntaxKind.EqualsToken &&
    isPropertyAccessExpression(left) &&
    isConstantThis(left.expression)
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
