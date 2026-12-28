import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node, SourceFile } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isClassLikeDeclaration,
  isFunctionLike,
  isNewExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { isAccessor } from './clearing.js';

const isAssignment = (n: Node): boolean =>
  isBinaryExpression(n) &&
  n.operatorToken.kind >= SyntaxKind.FirstAssignment &&
  n.operatorToken.kind <= SyntaxKind.LastAssignment;

export function clearingPlaces(e: Expression, sourceFile: SourceFile): readonly Node[] {
  const places: Node[] = [];
  const visit = (n: Node): void => {
    if (isFunctionLike(n) || isClassLikeDeclaration(n)) return;
    n.forEachChild(visit);
    if (isCallExpression(n) || isNewExpression(n) || isAssignment(n)) places.push(n);
    else if (isPropertyAccessExpression(n) && isAccessor(n.name.text, sourceFile))
      places.push(n.name);
  };
  visit(e);
  return places;
}
