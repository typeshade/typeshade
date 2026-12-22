// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).

import ts from 'typescript';
import { valueDeclaredIn } from './declared-name.js';
import { declarationOf } from './lower/closures.js';

export function fileFunctionNamed(callee: ts.Expression): ts.FunctionDeclaration | undefined {
  const members: string[] = [];
  let root = callee;
  while (ts.isPropertyAccessExpression(root)) {
    members.unshift(root.name.text);
    root = root.expression;
  }
  if (!ts.isIdentifier(root)) return undefined;
  let decl = declarationOf(root);
  for (const member of members) {
    if (decl === undefined || !ts.isModuleDeclaration(decl)) return undefined;
    decl = valueDeclaredIn(decl, member);
  }
  if (decl === undefined || !ts.isFunctionDeclaration(decl) || decl.body === undefined) {
    return undefined;
  }
  return ts.isSourceFile(decl.parent) || ts.isModuleBlock(decl.parent) ? decl : undefined;
}
