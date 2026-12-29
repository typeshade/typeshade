import type { Expression, ModuleDeclaration, Node } from 'typescript/ast';
import {
  isClassDeclaration,
  isEnumDeclaration,
  isFunctionDeclaration,
  isIdentifier,
  isModuleDeclaration,
  isParenthesizedExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { namespaceBeside, valueDeclaredIn } from './declared-name.js';
import { declarationOf } from './lower/closures.js';

function namespaceMergedWith(decl: Node): ModuleDeclaration | undefined {
  if (isModuleDeclaration(decl)) return decl;
  return isClassDeclaration(decl) || isFunctionDeclaration(decl) || isEnumDeclaration(decl)
    ? namespaceBeside(decl)
    : undefined;
}

export function fileValueNamed(path: Expression): Node | undefined {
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
