// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).

import type {
  ArrowFunction,
  Expression,
  FunctionDeclaration,
  FunctionExpression,
  Identifier,
  ModuleDeclaration,
  Node,
  PropertyAccessExpression,
} from 'typescript/ast';
import {
  isArrowFunction,
  isClassDeclaration,
  isEnumDeclaration,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isModuleBlock,
  isModuleDeclaration,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isSatisfiesExpression,
  isSourceFile,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { emittedNameOf, namespaceBeside, valueDeclaredIn } from './declared-name.js';
import { declarationOf } from './lower/closures.js';

type Callable = FunctionDeclaration | ArrowFunction | FunctionExpression;

function namespaceMergedWith(decl: Node): ModuleDeclaration | undefined {
  if (isModuleDeclaration(decl)) return decl;
  return isClassDeclaration(decl) || isFunctionDeclaration(decl) || isEnumDeclaration(decl)
    ? namespaceBeside(decl)
    : undefined;
}

function fileValueNamed(path: Expression): Node | undefined {
  const members: string[] = [];
  let root = path;
  while (isPropertyAccessExpression(root) || isParenthesizedExpression(root)) {
    if (isPropertyAccessExpression(root)) members.unshift(root.name.text);
    root = root.expression;
  }
  if (!isIdentifier(root)) return undefined;
  let decl = declarationOf(root);
  for (const member of members) {
    const ns = decl === undefined ? undefined : namespaceMergedWith(decl);
    if (ns === undefined) return undefined;
    decl = valueDeclaredIn(ns, member);
  }
  return decl;
}

export function fileFunctionNamed(callee: Expression): FunctionDeclaration | undefined {
  const decl = fileValueNamed(callee);
  if (decl === undefined || !isFunctionDeclaration(decl) || decl.body === undefined) {
    return undefined;
  }
  return isSourceFile(decl.parent) || isModuleBlock(decl.parent) ? decl : undefined;
}

export const namespaceMemberOf = (access: PropertyAccessExpression): Node | undefined =>
  fileValueNamed(access);

export function emittedNamespaceValueAt(access: PropertyAccessExpression): string | undefined {
  const decl = namespaceMemberOf(access);
  return decl !== undefined && isVariableDeclaration(decl)
    ? emittedNameOf(decl, access.name.text)
    : undefined;
}

export function emittedMemberAt(access: PropertyAccessExpression): string | undefined {
  const decl = namespaceMemberOf(access);
  return decl === undefined || isModuleDeclaration(decl)
    ? undefined
    : emittedNameOf(decl, access.name.text);
}

export function namespaceMemberCallee(callee: Expression): Callable | undefined {
  const decl = isPropertyAccessExpression(callee) ? namespaceMemberOf(callee) : undefined;
  if (decl === undefined) return undefined;
  if (isFunctionDeclaration(decl)) return decl;
  let held = isVariableDeclaration(decl) ? decl.initializer : undefined;
  while (held !== undefined && (isParenthesizedExpression(held) || isSatisfiesExpression(held))) {
    held = held.expression;
  }
  return held !== undefined && (isArrowFunction(held) || isFunctionExpression(held))
    ? held
    : undefined;
}

export function memberCalling(id: Identifier, f: Node): PropertyAccessExpression | undefined {
  const access = id.parent;
  return isPropertyAccessExpression(access) &&
    access.name === id &&
    namespaceMemberCallee(access) === f
    ? access
    : undefined;
}
