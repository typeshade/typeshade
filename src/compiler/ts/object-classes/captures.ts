import { SyntaxKind } from 'typescript/ast';
import type {
  Expression,
  FunctionDeclaration,
  FunctionLikeDeclaration,
  Identifier,
  Node,
  ObjectLiteralExpression,
} from 'typescript/ast';
import {
  findAncestor,
  isBinaryExpression,
  isElementAccessExpression,
  isFunctionDeclaration,
  isIdentifier,
  isParenthesizedExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isTypeNode,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { closureUse, declarationOf, functionAround } from '../lower/closures.js';
import { declaresFunction, localFunctionOf } from '../lower/local-functions/model.js';
import { literalAccessorsOf, literalMethodsOf } from './literal-struct.js';

export interface CapturedLocal {
  readonly decl: Node;
  readonly name: string;
  readonly use: Identifier;
}

export interface LiteralCaptures {
  readonly locals: readonly CapturedLocal[];
}

function firstUse(body: Node, decl: Node, name: string): Identifier | undefined {
  let found: Identifier | undefined;
  const walk = (n: Node): void => {
    if (found !== undefined || isTypeNode(n)) return;
    if (isIdentifier(n) && n.text === name && declarationOf(n) === decl) {
      found = n;
      return;
    }
    n.forEachChild(walk);
  };
  walk(body);
  return found;
}

export function capturesOfLiteral(node: ObjectLiteralExpression): LiteralCaptures {
  const locals: CapturedLocal[] = [];
  const reached = new Set<Node>();
  const take = (body: Node, fn: FunctionDeclaration): void => {
    const use = closureUse(fn, declaresFunction);
    for (const c of use.captures) {
      if (locals.some((l) => l.decl === c.decl)) continue;
      const at = firstUse(body, c.decl, c.name);
      if (at !== undefined) locals.push({ decl: c.decl, name: c.name, use: at });
    }
    for (const g of use.calls) {
      if (reached.has(g)) continue;
      reached.add(g);
      const callee = isFunctionDeclaration(g)
        ? g
        : isVariableDeclaration(g)
          ? localFunctionOf(g)
          : undefined;
      if (callee !== undefined) take(callee, callee as unknown as FunctionDeclaration);
    }
  };
  for (const member of [...literalMethodsOf(node), ...literalAccessorsOf(node)])
    take(member, member as unknown as FunctionDeclaration);
  return { locals };
}

function writtenTarget(node: Node): Expression | undefined {
  if (
    isBinaryExpression(node) &&
    node.operatorToken.kind >= SyntaxKind.FirstAssignment &&
    node.operatorToken.kind <= SyntaxKind.LastAssignment
  )
    return node.left;
  if (
    (isPrefixUnaryExpression(node) || isPostfixUnaryExpression(node)) &&
    (node.operator === SyntaxKind.PlusPlusToken || node.operator === SyntaxKind.MinusMinusToken)
  )
    return node.operand;
  return undefined;
}

function rootIdentifier(e: Expression): Identifier | undefined {
  let at = e;
  while (
    isParenthesizedExpression(at) ||
    isPropertyAccessExpression(at) ||
    isElementAccessExpression(at)
  )
    at = at.expression;
  return isIdentifier(at) ? at : undefined;
}

export function writesOf(decl: Node): Identifier[] {
  const around = functionAround(decl) as FunctionLikeDeclaration | undefined;
  if (around?.body === undefined) return [];
  const out: Identifier[] = [];
  const walk = (n: Node): void => {
    const target = writtenTarget(n);
    const root = target === undefined ? undefined : rootIdentifier(target);
    if (root !== undefined && declarationOf(root) === decl) out.push(root);
    n.forEachChild(walk);
  };
  walk(around.body);
  return out;
}

export function writtenAfter(decl: Node, literal: Node): Node | undefined {
  const around = functionAround(decl) as FunctionLikeDeclaration | undefined;
  if (around?.body === undefined) return undefined;
  let hit: Node | undefined;
  const walk = (n: Node): void => {
    if (hit !== undefined) return;
    const target = writtenTarget(n);
    const root = target === undefined ? undefined : rootIdentifier(target);
    if (
      root !== undefined &&
      declarationOf(root) === decl &&
      (root.pos >= literal.pos || findAncestor(root, (a) => a === literal) !== undefined)
    ) {
      hit = n;
      return;
    }
    n.forEachChild(walk);
  };
  walk(around.body);
  return hit;
}
