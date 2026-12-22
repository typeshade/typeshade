import ts from 'typescript';
import { closureUse, declarationOf, functionAround, thisOwnerOf } from '../lower/closures.js';
import { declaresFunction, localFunctionOf } from '../lower/local-functions/model.js';
import { literalAccessorsOf, literalMethodsOf } from './literal-struct.js';

export interface CapturedLocal {
  readonly decl: ts.Node;
  readonly name: string;
  readonly use: ts.Expression;
  readonly owns?: 'this';
}

export interface LiteralCaptures {
  readonly locals: readonly CapturedLocal[];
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

function firstThis(at: ts.Node): ts.Expression | undefined {
  return at.kind === ts.SyntaxKind.ThisKeyword || at.kind === ts.SyntaxKind.SuperKeyword
    ? (at as ts.Expression)
    : ts.forEachChild(at, firstThis);
}

export function capturesOfLiteral(node: ts.ObjectLiteralExpression): LiteralCaptures {
  const locals: CapturedLocal[] = [];
  const reached = new Set<ts.Node>();
  const take = (body: ts.Node, fn: ts.FunctionDeclaration): void => {
    const use = closureUse(fn, declaresFunction);
    const owner = use.usesThis ? thisOwnerOf(fn) : undefined;
    if (owner !== undefined && !locals.some((l) => l.decl === owner))
      locals.push({ decl: owner, name: 'this', use: firstThis(body)!, owns: 'this' });
    for (const c of use.captures) {
      if (locals.some((l) => l.decl === c.decl)) continue;
      const at = firstUse(body, c.decl, c.name);
      if (at !== undefined) locals.push({ decl: c.decl, name: c.name, use: at });
    }
    for (const g of use.calls) {
      if (reached.has(g)) continue;
      reached.add(g);
      const callee = ts.isFunctionDeclaration(g)
        ? g
        : ts.isVariableDeclaration(g)
          ? localFunctionOf(g)
          : undefined;
      if (callee !== undefined) take(callee, callee as unknown as ts.FunctionDeclaration);
    }
  };
  for (const member of [...literalMethodsOf(node), ...literalAccessorsOf(node)])
    take(member, member as unknown as ts.FunctionDeclaration);
  return { locals };
}

export const declaredAfter = (decl: ts.Node, literal: ts.Node): boolean =>
  decl.pos >= literal.end && functionAround(decl) === functionAround(literal);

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

export function writesOf(decl: ts.Node): ts.Identifier[] {
  const around = functionAround(decl) as ts.FunctionLikeDeclaration | undefined;
  if (around?.body === undefined) return [];
  const out: ts.Identifier[] = [];
  const walk = (n: ts.Node): void => {
    const target = writtenTarget(n);
    const root = target === undefined ? undefined : rootIdentifier(target);
    if (root !== undefined && declarationOf(root) === decl) out.push(root);
    ts.forEachChild(n, walk);
  };
  walk(around.body);
  return out;
}

export function writtenAfter(decl: ts.Node, literal: ts.Node): ts.Node | undefined {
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
