import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isElementAccessExpression,
  isIdentifier,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';

const CARRIES = new Set([
  SyntaxKind.PlusToken,
  SyntaxKind.MinusToken,
  SyntaxKind.AsteriskToken,
  SyntaxKind.SlashToken,
  SyntaxKind.PercentToken,
]);

export function readsNegativeAsWgsl(division: Expression): boolean {
  let n: Node = division;
  for (;;) {
    const p: Node = n.parent;
    if (isParenthesizedExpression(p) || isPrefixUnaryExpression(p)) n = p;
    else if (isBinaryExpression(p) && CARRIES.has(p.operatorToken.kind)) n = p;
    else if (isElementAccessExpression(p)) return p.argumentExpression === n;
    else {
      return isCallExpression(p) && isIdentifier(p.expression) && p.expression.text === 'u32';
    }
  }
}

export function heldWraps(division: Expression, allowed: readonly string[]): string[] {
  if (readsNegativeAsWgsl(division)) return [];
  return allowed.map((t) => (t === 'f32' ? 'f32(i32' : t));
}
