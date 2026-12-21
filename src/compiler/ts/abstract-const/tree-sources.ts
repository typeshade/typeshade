import ts from 'typescript';
import { typedNode } from './typed-node.js';
import { isTreeSource } from './written-syntax.js';

export function bigLiteralsOf(sourceFile: ts.SourceFile): ts.Expression[] {
  const out: ts.Expression[] = [];
  const visit = (n: ts.Node): void => {
    if (untypedTreeSource(n)) out.push(n as ts.Expression);
    ts.forEachChild(n, visit);
  };
  visit(sourceFile);
  return out;
}

export const untypedTreeSource = (n: ts.Node): boolean =>
  isTreeSource(n, (e) => typedNode(e) || ts.isElementAccessExpression(e));
