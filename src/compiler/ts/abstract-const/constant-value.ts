import { SyntaxKind } from 'typescript/ast';
import type { Expression, Identifier } from 'typescript/ast';
import { isBinaryExpression, isIdentifier, isPrefixUnaryExpression } from 'typescript/ast/is';
import { skipParenNodes, writtenNumber } from './written-syntax.js';
import { callsConstructor } from './constructor-callee.js';

export function maskValue(
  node: Expression,
  constantOf: (id: Identifier) => readonly [Expression, boolean] | undefined,
  declared = false,
): number | undefined {
  const n = skipParenNodes(node);
  const constant = isIdentifier(n) ? constantOf(n) : undefined;
  if (constant !== undefined) return maskValue(constant[0], constantOf, constant[1]);
  const call = callsConstructor(n, /^[iu]32$/) ? n : undefined;
  const v = declared ? writtenNumber(n) : call && writtenNumber(call.arguments[0]!);
  return v !== undefined && Number.isInteger(v) && v >= 0 && v <= 0x7fffffff ? v : undefined;
}

export function constantValue(
  node: Expression,
  initializerOf: (id: Identifier) => Expression | undefined,
  depth = 0,
  held = new Map<Expression, number | undefined>(),
): number | undefined {
  const n = skipParenNodes(node);
  const next = (e: Expression) => constantValue(e, initializerOf, depth + 1, held);
  if (depth > 32) return undefined;
  const v = writtenNumber(n);
  if (v !== undefined) return v;
  if (isIdentifier(n)) {
    const init = initializerOf(n);
    if (init === undefined) return undefined;
    if (!held.has(init)) held.set(init, next(init));
    return held.get(init);
  }
  if (isPrefixUnaryExpression(n)) {
    const x = next(n.operand);
    if (x === undefined) return undefined;
    return n.operator === SyntaxKind.MinusToken
      ? -x
      : n.operator === SyntaxKind.TildeToken
        ? ~x
        : undefined;
  }
  if (!isBinaryExpression(n)) return undefined;
  const a = next(n.left);
  const b = a === undefined ? undefined : next(n.right);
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
