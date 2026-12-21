import { ts } from '../api/index.js';
import { declarationOf } from './declaration-of.js';

export function calleeAt(
  name: string,
  at: ts.Node,
): ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression | undefined {
  for (let n: ts.Node | undefined = at.parent; n !== undefined; n = n.parent) {
    if (ts.isBlock(n) || ts.isSourceFile(n)) {
      for (const st of n.statements) {
        if (ts.isFunctionDeclaration(st) && st.name?.text === name) return st;
      }
    }
  }
  const d = declarationOf(name, at);
  if (
    d !== undefined &&
    ts.isVariableDeclaration(d) &&
    d.initializer !== undefined &&
    (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer))
  ) {
    return d.initializer;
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
