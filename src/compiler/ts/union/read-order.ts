// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type { Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isDoStatement,
  isForOfStatement,
  isForStatement,
  isFunctionLike,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isWhileStatement,
} from 'typescript/ast/is';
import type { ShaderType } from '../../../core/ir/types.js';
import { hasOneNumber, typeofClassOf } from './classes.js';

export interface ReadAt {
  readonly node: Node;
  readonly oneNumber: boolean;
  readonly integer: boolean;
}

const isInteger = (m: ShaderType): boolean =>
  (m.kind === 'scalar' && (m.scalar === 'i32' || m.scalar === 'u32')) ||
  (m.kind === 'vec' && (m.elem === 'i32' || m.elem === 'u32'));

export function readAt(node: Node, members: readonly ShaderType[]): ReadAt | undefined {
  if (members.filter((m) => typeofClassOf(m) === 'number').length > 1) return undefined;
  return { node, oneNumber: hasOneNumber(members), integer: members.some(isInteger) };
}

export const isLoop = (n: Node): boolean =>
  isForStatement(n) || isWhileStatement(n) || isDoStatement(n) || isForOfStatement(n);

const holds = (outer: Node, inner: Node): boolean =>
  outer.pos <= inner.pos && inner.end <= outer.end;

const divides = (n: Node): boolean =>
  (isBinaryExpression(n) &&
    (n.operatorToken.kind === SyntaxKind.SlashToken ||
      n.operatorToken.kind === SyntaxKind.SlashEqualsToken)) ||
  n.forEachChild(divides) === true;

export const dividesInteger = (write: Node, read: ReadAt): boolean =>
  read.integer && divides(write);

function isInAnotherFunction(write: Node, read: Node): boolean {
  for (let at: Node | undefined = write.parent; at !== undefined; at = at.parent)
    if (isFunctionLike(at) && !holds(at, read)) return true;
  return false;
}

export function runsAfter(write: Node, read: Node, region: Node): boolean {
  if (write.pos < read.end && !holds(write, read)) return false;
  if (isInAnotherFunction(write, read)) return false;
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
