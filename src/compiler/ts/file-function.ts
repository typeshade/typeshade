// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).

import type { Expression, FunctionDeclaration } from 'typescript/ast';
import {
  isFunctionDeclaration,
  isIdentifier,
  isModuleBlock,
  isModuleDeclaration,
  isPropertyAccessExpression,
  isSourceFile,
} from 'typescript/ast/is';
import { valueDeclaredIn } from './declared-name.js';
import { declarationOf } from './lower/closures.js';

export function fileFunctionNamed(callee: Expression): FunctionDeclaration | undefined {
  const members: string[] = [];
  let root = callee;
  while (isPropertyAccessExpression(root)) {
    members.unshift(root.name.text);
    root = root.expression;
  }
  if (!isIdentifier(root)) return undefined;
  let decl = declarationOf(root);
  for (const member of members) {
    if (decl === undefined || !isModuleDeclaration(decl)) return undefined;
    decl = valueDeclaredIn(decl, member);
  }
  if (decl === undefined || !isFunctionDeclaration(decl) || decl.body === undefined) {
    return undefined;
  }
  return isSourceFile(decl.parent) || isModuleBlock(decl.parent) ? decl : undefined;
}
