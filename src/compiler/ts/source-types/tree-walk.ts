import { SyntaxKind } from 'typescript/ast';
import type { Identifier, Node } from 'typescript/ast';
import {
  isArrowFunction,
  isBlock,
  isFunctionLike,
  isIterationStatement,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isVariableDeclaration,
} from 'typescript/ast/is';

export function eachOwn(body: Node, visit: (n: Node) => void): void {
  const walk = (n: Node): void => {
    if (n !== body && isFunctionLike(n) && !isArrowFunction(n)) return;
    visit(n);
    n.forEachChild(walk);
  };
  walk(body);
}

export function loopsAround(n: Node, body: Node): Node[] {
  const out: Node[] = [];
  for (let at: Node | undefined = n.parent; at !== undefined && at !== body; at = at.parent) {
    if (isIterationStatement(at, false)) out.push(at);
  }
  return out;
}

export const within = (n: Node, outer: Node): boolean =>
  n.getStart() >= outer.getStart() && n.end <= outer.end;

export const isStatement = (n: Node): boolean =>
  n.kind >= SyntaxKind.FirstStatement && n.kind <= SyntaxKind.LastStatement && !isBlock(n);

export function isPropertyName(n: Identifier): boolean {
  const p = n.parent;
  return (
    (isPropertyAccessExpression(p) && p.name === n) ||
    (isPropertyAssignment(p) && p.name === n) ||
    (isVariableDeclaration(p) && p.name === n)
  );
}
