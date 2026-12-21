import type {
  ArrowFunction,
  FunctionDeclaration,
  FunctionExpression,
  Node,
  SourceFile,
} from 'typescript/ast';
import {
  isArrowFunction,
  isBlock,
  isFunctionDeclaration,
  isFunctionExpression,
  isSourceFile,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { declarationOf } from './declaration-of.js';

export function calleeAt(
  name: string,
  at: Node,
): FunctionDeclaration | ArrowFunction | FunctionExpression | undefined {
  for (let n: Node | undefined = at.parent; n !== undefined; n = n.parent) {
    if (isBlock(n) || isSourceFile(n)) {
      for (const st of n.statements) {
        if (isFunctionDeclaration(st) && st.name?.text === name) return st;
      }
    }
  }
  const d = declarationOf(name, at);
  if (
    d !== undefined &&
    isVariableDeclaration(d) &&
    d.initializer !== undefined &&
    (isArrowFunction(d.initializer) || isFunctionExpression(d.initializer))
  ) {
    return d.initializer;
  }
  return undefined;
}

export function functionNamed(
  sourceFile: SourceFile,
  name: string,
): FunctionDeclaration | undefined {
  for (const st of sourceFile.statements) {
    if (isFunctionDeclaration(st) && st.name?.text === name) return st;
  }
  return undefined;
}
