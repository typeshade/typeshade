import ts from 'typescript';
import { kindlessSource } from './kindless-source.js';
import { typedNode } from './typed-node.js';
import { isTreeSource, writtenBitTree } from './written-syntax.js';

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

export function containsTree(node: ts.Node): boolean {
  if (ts.isExpression(node) && (writtenBitTree(node) || kindlessSource(node))) return true;
  return ts.forEachChild(node, (c) => (containsTree(c) ? true : undefined)) === true;
}
