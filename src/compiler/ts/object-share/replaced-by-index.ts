// Implements: Rule 7.9, Rule 8.8 (docs/language-design.md; traced in reqs/).
import type { CallExpression, Expression, Node, SourceFile } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isElementAccessExpression,
  isPropertyAccessExpression,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { bare, rootOf, writeTargets } from '../object-reference/places.js';
import { Reader, eachOwn } from '../source-types.js';
import { isHeldApart } from './held-apart.js';
import { losesItsObject, namedPlaces, type NamedPlace, type PlacesOf } from './named-places.js';
import { placesReplacedBy } from './replaces.js';
import { ASSIGNS, eachRunBy } from './uses.js';

function mayReplaceIn(run: Node, held: Expression, reader: Reader): boolean {
  const placesOf: PlacesOf = (e) => namedPlaces(e, reader, (x) => reader.isObject(x));
  const places = placesOf(held);
  let found = false;
  const look = (n: Node): void => {
    if (found) return;
    const isAssigned = isBinaryExpression(n) && ASSIGNS.has(n.operatorToken.kind);
    const replaced: readonly NamedPlace[] = [
      ...(isAssigned ? writeTargets(n).flatMap(placesOf) : []),
      ...placesReplacedBy(n, placesOf, reader),
    ];
    found = replaced.some((r) => places.some((named) => losesItsObject(named, r, reader)));
  };
  eachOwn(run, (n) => {
    look(n);
    eachRunBy(n, reader, look);
  });
  return found;
}

function isOfACopy(place: Expression, reader: Reader): boolean {
  const root = rootOf(place)?.name;
  const declared = root && reader.declOf(root.text, root);
  return declared !== undefined && isVariableDeclaration(declared) && isHeldApart(declared);
}

export function isReplacedByItsIndex(place: Expression, sourceFile: SourceFile): boolean {
  const at = bare(place);
  if (isPropertyAccessExpression(at)) return isReplacedByItsIndex(at.expression, sourceFile);
  if (!isElementAccessExpression(at)) return false;
  const reader = new Reader(sourceFile);
  if (isOfACopy(at, reader)) return false;
  return (
    mayReplaceIn(at.argumentExpression, at.expression, reader) ||
    isReplacedByItsIndex(at.expression, sourceFile)
  );
}

export function placeReplacedInChain(
  last: CallExpression,
  sourceFile: SourceFile,
): Expression | undefined {
  let root: Expression = last;
  while (isCallExpression(root)) {
    if (!isPropertyAccessExpression(root.expression)) return undefined;
    root = bare(root.expression.expression);
  }
  return isReplacedByRunning([last], root, sourceFile) ? root : undefined;
}

export const isReplacedByRunning = (
  run: readonly Node[],
  held: Expression,
  sourceFile: SourceFile,
): boolean => run.some((n) => mayReplaceIn(n, held, new Reader(sourceFile)));
