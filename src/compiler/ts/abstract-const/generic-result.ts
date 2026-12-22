import ts from 'typescript';
import { writtenResultText } from './written-syntax.js';

const ownNames = (f: ts.SignatureDeclaration): ReadonlySet<string> =>
  new Set((f.typeParameters ?? []).map((p) => p.name.text));

export function returnsTypeParameter(f: ts.SignatureDeclaration): boolean {
  const result = writtenResultText(f, f.getSourceFile());
  return result !== undefined && ownNames(f).has(result);
}

export function resultHoldsTypeParameter(f: ts.SignatureDeclaration): boolean {
  const own = ownNames(f);
  const holds = (n: ts.Node): boolean =>
    (ts.isIdentifier(n) && own.has(n.text)) || (ts.forEachChild(n, holds) ?? false);
  return f.type !== undefined && holds(f.type);
}

export const argumentsInResult = (f: ts.SignatureDeclaration, at: ts.Node): ts.Expression[] =>
  ts.isCallExpression(at) && returnsTypeParameter(f) ? [...at.arguments] : [];
