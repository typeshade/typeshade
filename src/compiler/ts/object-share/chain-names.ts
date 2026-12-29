import type { Expression, SourceFile, VariableDeclaration } from 'typescript/ast';
import {
  isCallExpression,
  isElementAccessExpression,
  isGetAccessorDeclaration,
  isIdentifier,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { membersRead } from '../object-reference/members.js';
import { bare } from '../object-reference/places.js';
import { nodeRunSet } from '../source-file/run-state.js';
import { Reader } from '../source-types.js';
import { objectGivenBackBy } from './given-back.js';
import { deeper, type NamedPlace, type PlacesOf } from './named-places.js';

const bound = nodeRunSet<VariableDeclaration>();

export const noteNamedThroughChain = (d: VariableDeclaration): void => bound.add(d);

export const namesFieldThroughChain = (
  d: VariableDeclaration,
  from: Expression,
  reader: Reader,
): boolean =>
  bound.has(d) &&
  isPropertyAccessExpression(from) &&
  !membersRead(from, reader).some(isGetAccessorDeclaration);

export function rootThroughChain(e: Expression, sourceFile: SourceFile): string | undefined {
  let at = bare(e);
  for (;;) {
    if (isIdentifier(at)) return at.text;
    if (isPropertyAccessExpression(at) || isElementAccessExpression(at)) at = bare(at.expression);
    else {
      const object = isCallExpression(at)
        ? objectGivenBackBy(at, new Reader(sourceFile))
        : undefined;
      if (object === undefined) return undefined;
      at = bare(object);
    }
  }
}

export function placesThroughChain(
  d: VariableDeclaration,
  from: Expression,
  placesOf: PlacesOf,
): readonly NamedPlace[] {
  if (!bound.has(d) || !isPropertyAccessExpression(from)) return placesOf(from);
  return deeper(placesOf(receiverOfChain(from.expression)), from.name.text);
}

function receiverOfChain(e: Expression): Expression {
  const at = bare(e);
  return isCallExpression(at) && isPropertyAccessExpression(at.expression)
    ? receiverOfChain(at.expression.expression)
    : at;
}
