import ts from 'typescript';
import { declarationOf } from './declaration-of.js';
import { skipParenNodes, writtenTypeText } from './written-syntax.js';

export function typedNode(node: ts.Expression): boolean {
  const n = skipParenNodes(node);
  if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) {
    return /^(i32|u32|f32|vec[234][iuf]?)$/.test(n.expression.text);
  }
  if (ts.isIdentifier(n)) {
    const d = declarationOf(n.text, n);
    return d !== undefined && writtenTypeText(d, n.getSourceFile()) !== undefined;
  }
  return false;
}
