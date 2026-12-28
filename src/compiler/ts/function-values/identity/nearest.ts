// Implements: Rule 8.17 (docs/language-design.md; traced in reqs/).
import { NodeFlags, SyntaxKind, type Expression, type Node } from 'typescript/ast';
import type { ClassLikeDeclaration, PropertyAccessExpression } from 'typescript/ast';
import {
  isArrowFunction,
  isClassLikeDeclaration,
  isDecorator,
  isEnumDeclaration,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isMethodDeclaration,
  isModuleDeclaration,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isVariableDeclaration,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import { staticBodies } from '../../class-names/static-chain.js';
import { nearestIn } from '../../class-names/static-member.js';
import { namespaceBeside, valueDeclaredIn } from '../../declared-name.js';
import { declarationNamed, functionAround } from '../../lower/closures.js';
import { unwrapped } from './unwrapped.js';

export type ThisClass = () => ClassLikeDeclaration | undefined;

export type Member =
  | { readonly kind: 'function'; readonly at: Node; readonly node: Node }
  | { readonly kind: 'private'; readonly at?: Node };

function heldAt(at: Node | undefined, seen: Set<Node>): Member | undefined {
  const node = at && functionAt(at, seen);
  return node && { kind: 'function', at: at!, node };
}

function staticOf(
  bodies: readonly ClassLikeDeclaration[],
  name: string,
  seen: Set<Node>,
): Member | undefined {
  const found = nearestIn(bodies, name);
  if (found === undefined) return undefined;
  if (name.startsWith('#') && found.body !== bodies[0]) return { kind: 'private', at: bodies[0]! };
  if (found.kind === 'merged') return heldAt(found.declared[0], seen);
  const method = found.declared.find((m) => isMethodDeclaration(m) && m.body !== undefined);
  if (method !== undefined) return { kind: 'function', at: method, node: method };
  const field = found.declared.find(isPropertyDeclaration);
  const node = field?.initializer && constantFunction(field.initializer, seen);
  return node && { kind: 'function', at: field!, node };
}

function memberOf(
  on: Expression,
  name: string,
  self: ThisClass,
  seen: Set<Node>,
): Member | undefined {
  if (on.kind === SyntaxKind.ThisKeyword) {
    const cls = self();
    return cls && staticOf(staticBodies(cls), name, seen);
  }
  if (on.kind === SyntaxKind.SuperKeyword) {
    let at: Node | undefined = on.parent;
    while (at !== undefined && !isClassLikeDeclaration(at)) at = at.parent;
    return at && staticOf(staticBodies(at).slice(1), name, seen);
  }
  const owner = ownerOf(on, self, seen);
  if (owner === undefined) return undefined;
  if (isModuleDeclaration(owner)) return heldAt(valueDeclaredIn(owner, name), seen);
  return isClassLikeDeclaration(owner) ? staticOf(staticBodies(owner), name, seen) : undefined;
}

function ownerOf(on: Expression, self: ThisClass, seen: Set<Node>): Node | undefined {
  if (isPropertyAccessExpression(on)) {
    const outer = ownerOf(on.expression, self, seen);
    return outer && valueDeclaredIn(outer, on.name.text);
  }
  if (!isIdentifier(on)) return undefined;
  const found = declarationNamed(on.text, on);
  if (found === undefined) return undefined;
  return isFunctionDeclaration(found) || isEnumDeclaration(found) ? namespaceBeside(found) : found;
}

export function memberRead(
  access: PropertyAccessExpression,
  self: ThisClass,
  seen: Set<Node> = new Set(),
): Member | undefined {
  return memberOf(access.expression, access.name.text, self, seen);
}

function functionAt(decl: Node, seen: Set<Node>): Node | undefined {
  if (seen.has(decl)) return undefined;
  seen.add(decl);
  if (isFunctionDeclaration(decl)) {
    return decl.body && !decl.modifiers?.some(isDecorator) ? decl : undefined;
  }
  if (!isVariableDeclaration(decl) || functionAround(decl) !== undefined) return undefined;
  const list = decl.parent;
  if (!isVariableDeclarationList(list) || (list.flags & NodeFlags.Const) === 0) return undefined;
  return decl.initializer && constantFunction(decl.initializer, seen);
}

function constantFunction(x: Expression, seen: Set<Node>): Node | undefined {
  const at = unwrapped(x);
  if (isArrowFunction(at) || isFunctionExpression(at)) return at;
  return declaredFunction(at, () => undefined, seen);
}

export function declaredFunction(
  x: Expression,
  self: ThisClass,
  seen: Set<Node> = new Set(),
): Node | undefined {
  if (isIdentifier(x)) {
    const decl = declarationNamed(x.text, x);
    return decl && functionAt(decl, seen);
  }
  if (!isPropertyAccessExpression(x)) return undefined;
  const found = memberRead(x, self, seen);
  return found?.kind === 'function' ? found.node : undefined;
}
