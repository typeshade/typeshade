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
import { declaredAt } from './declaration-of.js';

export function calleeAt(
  name: string,
  at: Node,
  before = at.pos,
): FunctionDeclaration | ArrowFunction | FunctionExpression | undefined {
  for (let scope = at.parent as Node | undefined; scope !== undefined; scope = scope.parent) {
    if (isBlock(scope) || isSourceFile(scope)) {
      for (const st of scope.statements) {
        if (isFunctionDeclaration(st) && st.name?.text === name) return st;
      }
    }
    const d = declaredAt(scope, name, before);
    if (d !== undefined) {
      return d !== 'pattern' &&
        isVariableDeclaration(d) &&
        d.initializer !== undefined &&
        (isArrowFunction(d.initializer) || isFunctionExpression(d.initializer))
        ? d.initializer
        : undefined;
    }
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
