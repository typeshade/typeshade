import type { Expression, Node, SignatureDeclaration } from 'typescript/ast';
import { isCallExpression, isIdentifier } from 'typescript/ast/is';
import { writtenResultText } from './written-syntax.js';

const ownNames = (f: SignatureDeclaration): ReadonlySet<string> =>
  new Set((f.typeParameters ?? []).map((p) => p.name.text));

export function returnsTypeParameter(f: SignatureDeclaration): boolean {
  const result = writtenResultText(f, f.getSourceFile());
  return result !== undefined && ownNames(f).has(result);
}

export function resultHoldsTypeParameter(f: SignatureDeclaration): boolean {
  const own = ownNames(f);
  const holds = (n: Node): boolean =>
    (isIdentifier(n) && own.has(n.text)) || (n.forEachChild(holds) ?? false);
  return f.type !== undefined && holds(f.type);
}

export const argumentsInResult = (f: SignatureDeclaration, at: Node): Expression[] =>
  isCallExpression(at) && returnsTypeParameter(f) ? [...at.arguments] : [];
