import { SyntaxKind } from 'typescript/ast';
import type { Node, VariableDeclaration } from 'typescript/ast';
import {
  isBinaryExpression,
  isElementAccessExpression,
  isForInStatement,
  isForOfStatement,
  isIdentifier,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import { declarationOf } from '../closures.js';

export function storesCounter(body: Node, counter: VariableDeclaration): boolean {
  const visit = (n: Node): boolean =>
    targetsOf(n).some((t) => reaches(t, counter)) ||
    n.forEachChild((c) => visit(c) || undefined) === true;
  return visit(body);
}

function targetsOf(n: Node): Node[] {
  if (isBinaryExpression(n)) {
    const k = n.operatorToken.kind;
    const assigns = k >= SyntaxKind.FirstAssignment && k <= SyntaxKind.LastAssignment;
    return assigns ? [n.left] : [];
  }
  if (isPrefixUnaryExpression(n) || isPostfixUnaryExpression(n)) {
    const steps =
      n.operator === SyntaxKind.PlusPlusToken || n.operator === SyntaxKind.MinusMinusToken;
    return steps ? [n.operand] : [];
  }
  if (isForOfStatement(n) || isForInStatement(n)) {
    return isVariableDeclarationList(n.initializer) ? [] : [n.initializer];
  }
  return [];
}

function reaches(target: Node, counter: VariableDeclaration): boolean {
  if (isIdentifier(target)) return declarationOf(target) === counter;
  if (isElementAccessExpression(target) || isPropertyAccessExpression(target)) return false;
  return target.forEachChild((c) => reaches(c, counter) || undefined) === true;
}
