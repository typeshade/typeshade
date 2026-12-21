import type { Expression, Node, SourceFile } from 'typescript/ast';
import { isElementAccessExpression, isExpression } from 'typescript/ast/is';
import { kindlessSource } from './kindless-source.js';
import { typedNode } from './typed-node.js';
import { isTreeSource, writtenBitTree } from './written-syntax.js';

export function bigLiteralsOf(sourceFile: SourceFile): Expression[] {
  const out: Expression[] = [];
  const visit = (n: Node): void => {
    if (untypedTreeSource(n)) out.push(n as Expression);
    n.forEachChild(visit);
  };
  visit(sourceFile);
  return out;
}

export const untypedTreeSource = (n: Node): boolean =>
  isTreeSource(n, (e) => typedNode(e) || isElementAccessExpression(e));

export function containsTree(node: Node): boolean {
  if (isExpression(node) && (writtenBitTree(node) || kindlessSource(node))) return true;
  return node.forEachChild((c) => (containsTree(c) ? true : undefined)) === true;
}
