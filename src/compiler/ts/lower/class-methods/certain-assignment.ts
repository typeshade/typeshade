import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type { Expression, Node } from 'typescript/ast';
import {
  isAsExpression,
  isBinaryExpression,
  isBlock,
  isCaseBlock,
  isConditionalExpression,
  isExpressionStatement,
  isFunctionLike,
  isIdentifier,
  isIfStatement,
  isIterationStatement,
  isNonNullExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isReturnStatement,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { reassignedAnywhere } from '../../abstract-const/reassigned-anywhere.js';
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

function alwaysNamesThis(e: Expression): boolean {
  if (isParenthesizedExpression(e) || isAsExpression(e) || isNonNullExpression(e)) {
    return alwaysNamesThis(e.expression);
  }
  if (e.kind === SyntaxKind.ThisKeyword) return true;
  const decl = isIdentifier(e) ? declarationOf(e) : undefined;
  return (
    decl !== undefined &&
    isVariableDeclaration(decl) &&
    decl.initializer !== undefined &&
    alwaysNamesThis(decl.initializer) &&
    ((decl.parent.flags & NodeFlags.Const) !== 0 || !reassignedAnywhere(decl))
  );
}

export function assignedField(n: Node): string | undefined {
  if (!isExpressionStatement(n) || !isBinaryExpression(n.expression)) return undefined;
  const { left, operatorToken } = n.expression;
  return operatorToken.kind === SyntaxKind.EqualsToken &&
    isPropertyAccessExpression(left) &&
    alwaysNamesThis(left.expression)
    ? left.name.text
    : undefined;
}

export function armsOf(n: Node): readonly [Node, Node] | undefined {
  if (isIfStatement(n)) {
    return n.elseStatement === undefined ? undefined : [n.thenStatement, n.elseStatement];
  }
  return isConditionalExpression(n) ? [n.whenTrue, n.whenFalse] : undefined;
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
