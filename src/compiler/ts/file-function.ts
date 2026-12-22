// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).

import ts from 'typescript';
import { emittedNameOf, namespaceBeside, valueDeclaredIn } from './declared-name.js';
import { declarationOf } from './lower/closures.js';

type Callable = ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression;

function namespaceMergedWith(decl: ts.Node): ts.ModuleDeclaration | undefined {
  if (ts.isModuleDeclaration(decl)) return decl;
  return ts.isClassDeclaration(decl) || ts.isFunctionDeclaration(decl) || ts.isEnumDeclaration(decl)
    ? namespaceBeside(decl)
    : undefined;
}

function fileValueNamed(path: ts.Expression): ts.Node | undefined {
  const members: string[] = [];
  let root = path;
  while (ts.isPropertyAccessExpression(root) || ts.isParenthesizedExpression(root)) {
    if (ts.isPropertyAccessExpression(root)) members.unshift(root.name.text);
    root = root.expression;
  }
  if (!ts.isIdentifier(root)) return undefined;
  let decl = declarationOf(root);
  for (const member of members) {
    const ns = decl === undefined ? undefined : namespaceMergedWith(decl);
    if (ns === undefined) return undefined;
    decl = valueDeclaredIn(ns, member);
  }
  return decl;
}

export function fileFunctionNamed(callee: ts.Expression): ts.FunctionDeclaration | undefined {
  const decl = fileValueNamed(callee);
  if (decl === undefined || !ts.isFunctionDeclaration(decl) || decl.body === undefined) {
    return undefined;
  }
  return ts.isSourceFile(decl.parent) || ts.isModuleBlock(decl.parent) ? decl : undefined;
}

export const namespaceMemberOf = (access: ts.PropertyAccessExpression): ts.Node | undefined =>
  fileValueNamed(access);

export function namesNamespaceAlone(path: ts.Expression): boolean {
  const decl = fileValueNamed(path);
  return decl !== undefined && ts.isModuleDeclaration(decl);
}

export function emittedNamespaceValueAt(access: ts.PropertyAccessExpression): string | undefined {
  const decl = namespaceMemberOf(access);
  return decl !== undefined && ts.isVariableDeclaration(decl)
    ? emittedNameOf(decl, access.name.text)
    : undefined;
}

export function emittedMemberAt(access: ts.PropertyAccessExpression): string | undefined {
  const decl = namespaceMemberOf(access);
  return decl === undefined || ts.isModuleDeclaration(decl)
    ? undefined
    : emittedNameOf(decl, access.name.text);
}

export function namespaceMemberCallee(callee: ts.Expression): Callable | undefined {
  const decl = ts.isPropertyAccessExpression(callee) ? namespaceMemberOf(callee) : undefined;
  if (decl === undefined) return undefined;
  if (ts.isFunctionDeclaration(decl)) return decl;
  let held = ts.isVariableDeclaration(decl) ? decl.initializer : undefined;
  while (held !== undefined && ts.isParenthesizedExpression(held)) held = held.expression;
  return held !== undefined && (ts.isArrowFunction(held) || ts.isFunctionExpression(held))
    ? held
    : undefined;
}

export function memberCalling(
  id: ts.Identifier,
  f: ts.Node,
): ts.PropertyAccessExpression | undefined {
  const access = id.parent;
  return ts.isPropertyAccessExpression(access) &&
    access.name === id &&
    namespaceMemberCallee(access) === f
    ? access
    : undefined;
}
