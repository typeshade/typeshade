import { SyntaxKind } from 'typescript/ast';
import type { Expression, Identifier } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isIdentifier,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';
import { skipParenNodes, writtenNumber } from './written-syntax.js';

export function maskValue(
  node: Expression,
  constantOf: (id: Identifier) => readonly [Expression, boolean] | undefined,
  declared = false,
): number | undefined {
  const n = skipParenNodes(node);
  const constant = isIdentifier(n) ? constantOf(n) : undefined;
  if (constant !== undefined) return maskValue(constant[0], constantOf, constant[1]);
  const call = isCallExpression(n) && /^[iu]32$/.test(n.expression.getText()) ? n : undefined;
  const v = declared ? writtenNumber(n) : call && writtenNumber(call.arguments[0]!);
  return v !== undefined && Number.isInteger(v) && v >= 0 && v <= 0x7fffffff ? v : undefined;
}

export function constantValue(
  node: Expression,
  initializerOf: (id: Identifier) => Expression | undefined,
  depth = 0,
): number | undefined {
  const n = skipParenNodes(node);
  if (depth > 32) return undefined;
  const v = writtenNumber(n);
  if (v !== undefined) return v;
  if (isIdentifier(n)) {
    const init = initializerOf(n);
    return init === undefined ? undefined : constantValue(init, initializerOf, depth + 1);
  }
  if (isPrefixUnaryExpression(n)) {
    const x = constantValue(n.operand, initializerOf, depth + 1);
    if (x === undefined) return undefined;
    return n.operator === SyntaxKind.MinusToken
      ? -x
      : n.operator === SyntaxKind.TildeToken
        ? ~x
        : undefined;
  }
  if (!isBinaryExpression(n)) return undefined;
  const a = constantValue(n.left, initializerOf, depth + 1);
  const b = constantValue(n.right, initializerOf, depth + 1);
  if (a === undefined || b === undefined) return undefined;
  switch (n.operatorToken.kind) {
    case SyntaxKind.PlusToken:
      return a + b;
    case SyntaxKind.MinusToken:
      return a - b;
    case SyntaxKind.AsteriskToken:
      return a * b;
    case SyntaxKind.BarToken:
      return a | b;
    case SyntaxKind.AmpersandToken:
      return a & b;
    case SyntaxKind.CaretToken:
      return a ^ b;
    case SyntaxKind.LessThanLessThanToken:
      return a << (b & 31);
    case SyntaxKind.GreaterThanGreaterThanToken:
      return a >> (b & 31);
    default:
      return undefined;
  }
}
