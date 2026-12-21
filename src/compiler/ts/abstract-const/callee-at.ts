import ts from 'typescript';
import { declaredAt } from './declaration-of.js';

export function calleeAt(
  name: string,
  at: ts.Node,
  before = at.pos,
): ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression | undefined {
  for (let scope = at.parent as ts.Node | undefined; scope !== undefined; scope = scope.parent) {
    if (ts.isBlock(scope) || ts.isSourceFile(scope)) {
      for (const st of scope.statements) {
        if (ts.isFunctionDeclaration(st) && st.name?.text === name) return st;
      }
    }
    const d = declaredAt(scope, name, before);
    if (d !== undefined) {
      return d !== 'pattern' &&
        ts.isVariableDeclaration(d) &&
        d.initializer !== undefined &&
        (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer))
        ? d.initializer
        : undefined;
    }
  }
  return undefined;
}

export function functionNamed(
  sourceFile: ts.SourceFile,
  name: string,
): ts.FunctionDeclaration | undefined {
  for (const st of sourceFile.statements) {
    if (ts.isFunctionDeclaration(st) && st.name?.text === name) return st;
  }
  return undefined;
}
