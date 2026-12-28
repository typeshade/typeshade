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
  isFunctionDeclaration,
  isIdentifier,
  isTypeNode,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { closureUse, declarationOf, functionAround } from '../lower/closures.js';
import { thisOwnerOf } from '../lower/this-owner.js';
import { declaresFunction } from '../lower/local-functions/declares-function.js';
import { localGenericNamed } from '../lower/local-functions/generic-alias.js';
import { localFunctionOf } from '../lower/local-functions/model.js';
import { rootOf, writeTargets } from '../object-reference/places.js';
import { literalAccessorsOf, literalMethodsOf } from './literal-struct.js';

export interface CapturedLocal {
  readonly decl: Node;
  readonly name: string;
  readonly use: Expression;
  readonly owns?: 'this';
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

function firstThis(at: Node): Expression | undefined {
  return at.kind === SyntaxKind.ThisKeyword || at.kind === SyntaxKind.SuperKeyword
    ? (at as Expression)
    : at.forEachChild(firstThis);
}

export function capturesOfLiteral(node: ObjectLiteralExpression): LiteralCaptures {
  const locals: CapturedLocal[] = [];
  const reached = new Set<Node>();
  const take = (body: Node, fn: FunctionDeclaration): void => {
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
      const callee = isFunctionDeclaration(g)
        ? g
        : isVariableDeclaration(g)
          ? (localFunctionOf(g) ?? localGenericNamed(g))
          : undefined;
      if (callee !== undefined) take(callee, callee as unknown as FunctionDeclaration);
    }
  };
  for (const member of [...literalMethodsOf(node), ...literalAccessorsOf(node)])
    take(member, member as unknown as FunctionDeclaration);
  return { locals };
}

export const declaredAfter = (decl: Node, literal: Node): boolean =>
  decl.pos >= literal.end && functionAround(decl) === functionAround(literal);

const writtenPlaces = (n: Node, decl: Node): Identifier[] =>
  writeTargets(n).flatMap((target) => {
    const root = rootOf(target)?.name;
    return root !== undefined && declarationOf(root) === decl ? [root] : [];
  });

export function writesOf(decl: Node): Identifier[] {
  const around = functionAround(decl) as FunctionLikeDeclaration | undefined;
  if (around?.body === undefined) return [];
  const out: Identifier[] = [];
  const walk = (n: Node): void => {
    out.push(...writtenPlaces(n, decl));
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
    const after = (w: Identifier): boolean =>
      w.pos >= literal.pos || findAncestor(w, (a) => a === literal) !== undefined;
    if (writtenPlaces(n, decl).some(after)) {
      hit = n;
      return;
    }
    n.forEachChild(walk);
  };
  walk(around.body);
  return hit;
}
