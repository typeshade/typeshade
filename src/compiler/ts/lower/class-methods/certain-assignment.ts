import { SyntaxKind } from 'typescript/ast';
import type { Expression, ForStatement, Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isConditionalExpression,
  isExpressionStatement,
  isForStatement,
  isIdentifier,
  isIfStatement,
  isNumericLiteral,
  isPropertyAccessExpression,
  isVariableDeclarationList,
} from 'typescript/ast/is';

const SHORT_CIRCUITS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.AmpersandAmpersandToken,
  SyntaxKind.BarBarToken,
  SyntaxKind.QuestionQuestionToken,
  SyntaxKind.AmpersandAmpersandEqualsToken,
  SyntaxKind.BarBarEqualsToken,
  SyntaxKind.QuestionQuestionEqualsToken,
]);

export interface Choice {
  readonly test: Node;
  readonly arms: readonly Node[];
}

export function choiceOf(n: Node): Choice | undefined {
  if (isIfStatement(n)) {
    const { thenStatement, elseStatement } = n;
    return {
      test: n.expression,
      arms: elseStatement === undefined ? [thenStatement] : [thenStatement, elseStatement],
    };
  }
  if (isConditionalExpression(n)) return { test: n.condition, arms: [n.whenTrue, n.whenFalse] };
  return isBinaryExpression(n) && SHORT_CIRCUITS.has(n.operatorToken.kind)
    ? { test: n.left, arms: [n.right] }
    : undefined;
}

export function isLoopWithATurn(n: Node): n is ForStatement {
  if (!isForStatement(n) || n.initializer === undefined || n.condition === undefined) return false;
  if (!isVariableDeclarationList(n.initializer) || !isBinaryExpression(n.condition)) return false;
  const { left, operatorToken, right } = n.condition;
  const counter = n.initializer.declarations.find(
    (d) => isIdentifier(d.name) && isIdentifier(left) && d.name.text === left.text,
  );
  const start = counter?.initializer;
  if (start === undefined || !isNumericLiteral(start) || !isNumericLiteral(right)) return false;
  const [from, to] = [Number(start.text), Number(right.text)];
  return (
    (operatorToken.kind === SyntaxKind.LessThanToken && from < to) ||
    (operatorToken.kind === SyntaxKind.LessThanEqualsToken && from <= to)
  );
}

export function assignedField(
  n: Node,
  isObject: (receiver: Expression) => boolean,
): string | undefined {
  if (!isExpressionStatement(n) || !isBinaryExpression(n.expression)) return undefined;
  const { left, operatorToken } = n.expression;
  return operatorToken.kind === SyntaxKind.EqualsToken &&
    isPropertyAccessExpression(left) &&
    isObject(left.expression)
    ? left.name.text
    : undefined;
}
