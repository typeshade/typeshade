import ts from 'typescript';
import { declarationOf } from './declaration-of.js';
import { writtenByPattern } from './i32-minimum.js';
import { identifiersNamed, skipParenUp } from './syntax-lookup.js';

type Held = ts.VariableDeclaration | ts.ParameterDeclaration;

const isName = (id: ts.Identifier): boolean => {
  const p = id.parent;
  return (
    (ts.isPropertyAccessExpression(p) && p.name === id) ||
    ((ts.isPropertyAssignment(p) ||
      ts.isVariableDeclaration(p) ||
      ts.isParameter(p) ||
      ts.isPropertyDeclaration(p) ||
      ts.isPropertySignature(p) ||
      ts.isMethodDeclaration(p) ||
      ts.isFunctionDeclaration(p)) &&
      p.name === id)
  );
};

export function usesOf(d: Held): readonly ts.Identifier[] {
  if (!ts.isIdentifier(d.name)) return [];
  const name = d.name.text;
  return identifiersNamed(d.getSourceFile(), name).filter((id) => {
    if (id === d.name || isName(id)) return false;
    const found = declarationOf(name, id);
    return found === d || found === undefined;
  });
}

function stores(id: ts.Identifier): boolean {
  if (writtenByPattern(id)) return true;
  const target = skipParenUp(id);
  const p = target.parent;
  if (ts.isBinaryExpression(p)) {
    const op = p.operatorToken.kind;
    return (
      p.left === target && op >= ts.SyntaxKind.FirstAssignment && op <= ts.SyntaxKind.LastAssignment
    );
  }
  return (
    (ts.isPrefixUnaryExpression(p) || ts.isPostfixUnaryExpression(p)) &&
    (p.operator === ts.SyntaxKind.PlusPlusToken || p.operator === ts.SyntaxKind.MinusMinusToken)
  );
}

export const storedAgain = (d: Held): boolean => usesOf(d).some(stores);
