import ts from 'typescript';
import { declarationOf } from './declaration-of.js';
import { identifiersNamed, skipParenUp } from './syntax-lookup.js';

export function reassignedAnywhere(d: ts.VariableDeclaration): boolean {
  if (!ts.isIdentifier(d.name)) return false;
  const name = d.name.text;
  return identifiersNamed(d.getSourceFile(), name).some((id) => {
    if (id === d.name) return false;
    const p = skipParenUp(id);
    const parent = p.parent;
    const target =
      (ts.isBinaryExpression(parent) &&
        parent.left === p &&
        parent.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
        parent.operatorToken.kind <= ts.SyntaxKind.LastAssignment) ||
      ((ts.isPrefixUnaryExpression(parent) || ts.isPostfixUnaryExpression(parent)) &&
        (parent.operator === ts.SyntaxKind.PlusPlusToken ||
          parent.operator === ts.SyntaxKind.MinusMinusToken));
    return target && declarationOf(name, id) === d;
  });
}
