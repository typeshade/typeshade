import { SyntaxKind } from 'typescript/ast';
import type { ConciseBody, Node, PropertyDeclaration } from 'typescript/ast';
import {
  isArrowFunction,
  isBlock,
  isFunctionExpression,
  isFunctionLike,
  isParenthesizedExpression,
  isReturnStatement,
} from 'typescript/ast/is';
import { isStoredField } from '../structs/stored-fields.js';

export function returnsThis(body: ConciseBody | undefined): boolean {
  if (body === undefined) return false;
  if (!isBlock(body)) {
    let e: Node = body;
    while (isParenthesizedExpression(e)) e = e.expression;
    return e.kind === SyntaxKind.ThisKeyword;
  }
  let found = 0;
  let other = false;
  const walk = (n: Node): void => {
    if (other) return;
    if (isFunctionLike(n) && n !== body.parent) return;
    if (isReturnStatement(n)) {
      let e = n.expression;
      while (e !== undefined && isParenthesizedExpression(e)) e = e.expression;
      if (e !== undefined && e.kind === SyntaxKind.ThisKeyword) found++;
      else other = true;
      return;
    }
    n.forEachChild(walk);
  };
  body.forEachChild(walk);
  return found > 0 && !other;
}

export const holdsFunction = (member: PropertyDeclaration): boolean =>
  !isStoredField(member) &&
  member.initializer !== undefined &&
  (isArrowFunction(member.initializer) || isFunctionExpression(member.initializer));
