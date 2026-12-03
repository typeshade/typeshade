import ts from 'typescript';
import { closureUse, declarationOf, functionAround } from '../lower/closures.js';
import { declaresFunction } from '../lower/local-functions/model.js';
import { literalMethodsOf } from './literal-struct.js';

export interface CapturedLocal {
  readonly decl: ts.Node;
  readonly name: string;
  readonly use: ts.Identifier;
}

export interface LiteralCaptures {
  readonly locals: readonly CapturedLocal[];
  readonly calledLocalFunction: ts.Node | undefined;
}

function firstUse(body: ts.Node, decl: ts.Node, name: string): ts.Identifier | undefined {
  let found: ts.Identifier | undefined;
  const walk = (n: ts.Node): void => {
    if (found !== undefined || ts.isTypeNode(n)) return;
    if (ts.isIdentifier(n) && n.text === name && declarationOf(n) === decl) {
      found = n;
      return;
    }
    ts.forEachChild(n, walk);
  };
  walk(body);
  return found;
}

export function capturesOfLiteral(node: ts.ObjectLiteralExpression): LiteralCaptures {
  const locals: CapturedLocal[] = [];
  let calledLocalFunction: ts.Node | undefined;
  for (const method of literalMethodsOf(node)) {
    const use = closureUse(method as unknown as ts.FunctionDeclaration, declaresFunction);
    for (const g of use.calls) calledLocalFunction ??= g;
    for (const c of use.captures) {
      if (locals.some((l) => l.decl === c.decl)) continue;
      const at = firstUse(method, c.decl, c.name);
      if (at !== undefined) locals.push({ decl: c.decl, name: c.name, use: at });
    }
  }
  return { locals, calledLocalFunction };
}

function writtenTarget(node: ts.Node): ts.Expression | undefined {
  if (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
    node.operatorToken.kind <= ts.SyntaxKind.LastAssignment
  )
    return node.left;
  if (
    (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
    (node.operator === ts.SyntaxKind.PlusPlusToken ||
      node.operator === ts.SyntaxKind.MinusMinusToken)
  )
    return node.operand;
  return undefined;
}

function rootIdentifier(e: ts.Expression): ts.Identifier | undefined {
  let at = e;
  while (
    ts.isParenthesizedExpression(at) ||
    ts.isPropertyAccessExpression(at) ||
    ts.isElementAccessExpression(at)
  )
    at = at.expression;
  return ts.isIdentifier(at) ? at : undefined;
}

export function writtenAfter(
  decl: ts.Node,
  literal: ts.ObjectLiteralExpression,
): ts.Node | undefined {
  const around = functionAround(decl) as ts.FunctionLikeDeclaration | undefined;
  if (around?.body === undefined) return undefined;
  let hit: ts.Node | undefined;
  const walk = (n: ts.Node): void => {
    if (hit !== undefined) return;
    const target = writtenTarget(n);
    const root = target === undefined ? undefined : rootIdentifier(target);
    if (
      root !== undefined &&
      declarationOf(root) === decl &&
      (root.pos >= literal.pos || ts.findAncestor(root, (a) => a === literal) !== undefined)
    ) {
      hit = n;
      return;
    }
    ts.forEachChild(n, walk);
  };
  walk(around.body);
  return hit;
}
