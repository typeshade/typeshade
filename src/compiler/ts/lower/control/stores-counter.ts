import ts from 'typescript';
import { declarationOf } from '../closures.js';

export function storesCounter(body: ts.Node, counter: ts.VariableDeclaration): boolean {
  const visit = (n: ts.Node): boolean =>
    targetsOf(n).some((t) => reaches(t, counter)) ||
    ts.forEachChild(n, (c) => visit(c) || undefined) === true;
  return visit(body);
}

function targetsOf(n: ts.Node): ts.Node[] {
  if (ts.isBinaryExpression(n)) {
    const k = n.operatorToken.kind;
    const assigns = k >= ts.SyntaxKind.FirstAssignment && k <= ts.SyntaxKind.LastAssignment;
    return assigns ? [n.left] : [];
  }
  if (ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) {
    const steps =
      n.operator === ts.SyntaxKind.PlusPlusToken || n.operator === ts.SyntaxKind.MinusMinusToken;
    return steps ? [n.operand] : [];
  }
  if (ts.isForOfStatement(n) || ts.isForInStatement(n)) {
    return ts.isVariableDeclarationList(n.initializer) ? [] : [n.initializer];
  }
  return [];
}

function reaches(target: ts.Node, counter: ts.VariableDeclaration): boolean {
  if (ts.isIdentifier(target)) return declarationOf(target) === counter;
  if (ts.isElementAccessExpression(target) || ts.isPropertyAccessExpression(target)) return false;
  return ts.forEachChild(target, (c) => reaches(c, counter) || undefined) === true;
}
