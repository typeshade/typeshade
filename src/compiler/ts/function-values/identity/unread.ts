// Implements: Rule 8.17 (docs/language-design.md; traced in reqs/).
import { SyntaxKind, type Expression, type Node } from 'typescript/ast';
import type { Identifier, PropertyAccessExpression } from 'typescript/ast';
import {
  isBindingElement,
  isCallExpression,
  isClassLikeDeclaration,
  isConditionalExpression,
  isElementAccessExpression,
  isFunctionDeclaration,
  isFunctionLike,
  isIdentifier,
  isModuleDeclaration,
  isNewExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isTypeNode,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { declarationNamed } from '../../lower/closures.js';
import { memberRead, type ThisClass } from './nearest.js';

export interface Unread {
  readonly node: Node;
  readonly early?: string;
  readonly why?: string;
}

const within = (node: Node, outer: Node): boolean => node.pos >= outer.pos && node.end <= outer.end;

function isEarly(read: Node, decl: Node): boolean {
  for (let at: Node | undefined = decl.parent; at !== undefined; at = at.parent) {
    if (isModuleDeclaration(at) && !within(read, at) && read.end <= at.pos) return true;
  }
  if (isFunctionDeclaration(decl)) return false;
  const owner = decl.parent;
  if (owner !== undefined && isClassLikeDeclaration(owner)) {
    if (!within(read, owner)) return read.pos < owner.end;
    return isPropertyDeclaration(decl) && read.pos < decl.end;
  }
  if (isClassLikeDeclaration(decl)) return !within(read, decl) && read.pos < decl.end;
  return (isVariableDeclaration(decl) || isBindingElement(decl)) && read.pos < decl.end;
}

interface Walk {
  readonly constant: boolean;
  readonly self: ThisClass;
  readonly seen: Set<Node>;
}

const SENTENCES = {
  accessor: 'reads a getter or a setter, and the compiler does not compare what one gives',
  hidden: 'hides a member of a base class, and the compiler cannot tell which function it reads',
  private: 'reads a private member through a subclass, where JavaScript throws a TypeError',
} as const;

function initializerOf(decl: Node): Expression | undefined {
  return isVariableDeclaration(decl) || isPropertyDeclaration(decl) ? decl.initializer : undefined;
}

function declared(read: Node, text: string, decl: Node, walk: Walk): Unread | undefined {
  if (walk.constant && isEarly(read, decl)) return { node: read, early: text };
  const init = initializerOf(decl);
  if (init === undefined || walk.seen.has(decl)) return undefined;
  walk.seen.add(decl);
  return unreadIn(init, walk);
}

function named(id: Identifier, walk: Walk): Unread | undefined {
  const decl = declarationNamed(id.text, id);
  return decl && declared(id, id.text, decl, walk);
}

function accessed(access: PropertyAccessExpression, walk: Walk): Unread | undefined {
  const on = access.expression;
  const isKeyword = on.kind === SyntaxKind.ThisKeyword || on.kind === SyntaxKind.SuperKeyword;
  const before = isKeyword ? undefined : unreadIn(on, walk);
  if (before !== undefined) return before;
  const found = memberRead(access, walk.self);
  if (found === undefined) return undefined;
  if (found.kind !== 'function') {
    return {
      node: access,
      why: `"${access.getText()}" ${SENTENCES[found.kind]}`,
    };
  }
  return declared(access, access.getText(), found.at, walk);
}

function unreadIn(node: Node, walk: Walk): Unread | undefined {
  if (isFunctionLike(node) || isTypeNode(node)) return undefined;
  if (isIdentifier(node)) return named(node, walk);
  if (isPropertyAccessExpression(node)) return accessed(node, walk);
  if (isPropertyAssignment(node)) return unreadIn(node.initializer, walk);
  if (!walk.constant) {
    if (isCallExpression(node) || isNewExpression(node)) return undefined;
    if (isElementAccessExpression(node)) return unreadIn(node.expression, walk);
    if (isConditionalExpression(node)) {
      return unreadIn(node.whenTrue, walk) ?? unreadIn(node.whenFalse, walk);
    }
  }
  return node.forEachChild((child) => unreadIn(child, walk));
}

export const unreadSide = (
  side: Expression,
  constant: boolean,
  self: ThisClass,
): Unread | undefined => unreadIn(side, { constant, self, seen: new Set() });
