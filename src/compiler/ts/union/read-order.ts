// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type { Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isDoStatement,
  isForOfStatement,
  isForStatement,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isWhileStatement,
} from 'typescript/ast/is';

export interface ReadAt {
  readonly node: Node;
  readonly oneNumber: boolean;
}

export const isLoop = (n: Node): boolean =>
  isForStatement(n) || isWhileStatement(n) || isDoStatement(n) || isForOfStatement(n);

const holds = (outer: Node, inner: Node): boolean =>
  outer.pos <= inner.pos && inner.end <= outer.end;

export function runsAfter(write: Node, read: Node, region: Node): boolean {
  if (write.pos < read.end && !holds(write, read)) return false;
  for (
    let at: Node | undefined = read.parent;
    at !== undefined && holds(region, at);
    at = at.parent
  )
    if (isLoop(at) && holds(at, write)) return false;
  return true;
}

const ARITHMETIC = new Set([
  SyntaxKind.PlusEqualsToken,
  SyntaxKind.MinusEqualsToken,
  SyntaxKind.AsteriskEqualsToken,
  SyntaxKind.SlashEqualsToken,
  SyntaxKind.PercentEqualsToken,
]);

export const isArithmeticWrite = (n: Node): boolean =>
  isBinaryExpression(n)
    ? ARITHMETIC.has(n.operatorToken.kind)
    : isPrefixUnaryExpression(n) || isPostfixUnaryExpression(n);
