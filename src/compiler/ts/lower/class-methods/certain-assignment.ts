import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isConditionalExpression,
  isExpressionStatement,
  isForStatement,
  isIfStatement,
  isPropertyAccessExpression,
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

export function assignedField(
  n: Node,
  isObject: (receiver: Expression) => boolean,
): string | undefined {
  const isLoopStart =
    n.parent !== undefined && isForStatement(n.parent) && n.parent.initializer === n;
  const assignment = isLoopStart ? n : isExpressionStatement(n) ? n.expression : undefined;
  if (assignment === undefined || !isBinaryExpression(assignment)) return undefined;
  const { left, operatorToken } = assignment;
  return operatorToken.kind === SyntaxKind.EqualsToken &&
    isPropertyAccessExpression(left) &&
    isObject(left.expression)
    ? left.name.text
    : undefined;
}
