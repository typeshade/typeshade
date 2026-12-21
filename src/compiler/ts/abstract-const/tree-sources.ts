import type { Expression, Node, SourceFile } from 'typescript/ast';
import { isElementAccessExpression } from 'typescript/ast/is';
import { typedNode } from './typed-node.js';
import { isTreeSource } from './written-syntax.js';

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
