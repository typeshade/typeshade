import ts from 'typescript';

export function storesName(body: ts.Node, name: string): boolean {
  const visit = (n: ts.Node): boolean =>
    targetsOf(n).some((t) => reaches(t, name)) ||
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
  return [];
}

function reaches(target: ts.Node, name: string): boolean {
  if (ts.isIdentifier(target)) return target.text === name;
  if (ts.isElementAccessExpression(target) || ts.isPropertyAccessExpression(target)) return false;
  return ts.forEachChild(target, (c) => reaches(c, name) || undefined) === true;
}
