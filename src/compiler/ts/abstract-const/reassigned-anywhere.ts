import { SyntaxKind } from 'typescript/ast';
import type { ParameterDeclaration, VariableDeclaration } from 'typescript/ast';
import {
  isBinaryExpression,
  isIdentifier,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';
import { declarationOf } from './declaration-of.js';
import { identifiersNamed, skipParenUp } from './syntax-lookup.js';

export function reassignedAnywhere(d: VariableDeclaration | ParameterDeclaration): boolean {
  if (!isIdentifier(d.name)) return false;
  const name = d.name.text;
  return identifiersNamed(d.getSourceFile(), name).some((id) => {
    if (id === d.name) return false;
    const p = skipParenUp(id);
    const parent = p.parent;
    const target =
      (isBinaryExpression(parent) &&
        parent.left === p &&
        parent.operatorToken.kind >= SyntaxKind.FirstAssignment &&
        parent.operatorToken.kind <= SyntaxKind.LastAssignment) ||
      ((isPrefixUnaryExpression(parent) || isPostfixUnaryExpression(parent)) &&
        (parent.operator === SyntaxKind.PlusPlusToken ||
          parent.operator === SyntaxKind.MinusMinusToken));
    return target && declarationOf(name, id) === d;
  });
}
