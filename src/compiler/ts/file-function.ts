// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).

import type {
  ArrowFunction,
  Expression,
  FunctionDeclaration,
  FunctionExpression,
  Identifier,
  Node,
  PropertyAccessExpression,
} from 'typescript/ast';
import {
  isArrowFunction,
  isFunctionDeclaration,
  isFunctionExpression,
  isModuleBlock,
  isModuleDeclaration,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isSatisfiesExpression,
  isSourceFile,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { emittedNameOf } from './declared-name.js';
import { fileValueNamed } from './file-value.js';

type Callable = FunctionDeclaration | ArrowFunction | FunctionExpression;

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
