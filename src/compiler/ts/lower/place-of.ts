import { ts } from '../api/index.js';

export function placeOf(node: ts.Expression): ts.Node {
  const p = node.parent;
  if (
    (ts.isVariableDeclaration(p) && p.initializer === node) ||
    (ts.isPropertyAssignment(p) && p.initializer === node) ||
    (ts.isReturnStatement(p) && p.expression === node) ||
    (ts.isBinaryExpression(p) &&
      p.right === node &&
      p.operatorToken.kind === ts.SyntaxKind.EqualsToken)
  ) {
    return p;
  }
  return node;
}
