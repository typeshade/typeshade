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
import { writtenUnder } from '../lower/local-functions/typed-signature.js';
import { isStoredField } from '../structs/stored-fields.js';
import { isStaticMember } from './member-modifiers.js';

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

export const holdsFunction = (member: PropertyDeclaration): boolean => {
  if (isStoredField(member) || member.initializer === undefined) return false;
  const held = isStaticMember(member) ? writtenUnder(member.initializer) : member.initializer;
  return isArrowFunction(held) || isFunctionExpression(held);
};
