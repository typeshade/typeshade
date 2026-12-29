import type { Expression, VariableDeclaration } from 'typescript/ast';
import {
  isCallExpression,
  isGetAccessorDeclaration,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { membersRead } from '../object-reference/members.js';
import { sameObjectOf } from '../object-reference/origins.js';
import { bare } from '../object-reference/places.js';
import { nodeRunSet } from '../source-file/run-state.js';
import type { Reader } from '../source-types.js';

const bound = nodeRunSet<VariableDeclaration>();

export const noteNamedThroughChain = (d: VariableDeclaration): void => bound.add(d);

export const namesFieldThroughChain = (
  d: VariableDeclaration,
  from: Expression,
  reader: Reader,
): boolean =>
  bound.has(d) &&
  isPropertyAccessExpression(from) &&
  !membersRead(from, reader).some(isGetAccessorDeclaration) &&
  isChainOfMethods(from.expression, reader);

function isChainOfMethods(e: Expression, reader: Reader): boolean {
  let at = bare(e);
  while (isCallExpression(at)) {
    const receiver = sameObjectOf(at, reader.sourceFile);
    if (receiver === undefined) return false;
    at = bare(receiver);
  }
  return true;
}
