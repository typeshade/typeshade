import { SyntaxKind } from 'typescript/ast';
import type { Expression } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isIdentifier,
  isNumericLiteral,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';
import { underAssertions } from '../../narrowing/absent-sources.js';

const HANDS_ON_AN_OPERAND: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.QuestionQuestionToken,
  SyntaxKind.BarBarToken,
  SyntaxKind.AmpersandAmpersandToken,
  SyntaxKind.CommaToken,
]);

const CONVERSION = /^(f32|f64|i32|u32|bool)$/;

export function isLiteralOrOperation(node: Expression): boolean {
  const e = underAssertions(node);
  if (isNumericLiteral(e) || isPrefixUnaryExpression(e)) return true;
  if (e.kind === SyntaxKind.TrueKeyword || e.kind === SyntaxKind.FalseKeyword) return true;
  if (isCallExpression(e))
    return (
      isIdentifier(e.expression) &&
      CONVERSION.test(e.expression.text) &&
      e.arguments.every(isLiteralOrOperation)
    );
  if (!isBinaryExpression(e)) return false;
  const op = e.operatorToken.kind;
  const isAssignment = op >= SyntaxKind.FirstAssignment && op <= SyntaxKind.LastAssignment;
  return !isAssignment && !HANDS_ON_AN_OPERAND.has(op);
}
