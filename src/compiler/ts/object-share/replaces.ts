// Implements: Rule 8.25 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type { Expression, Identifier, Node } from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isBinaryExpression,
  isCallExpression,
  isElementAccessExpression,
  isIdentifier,
  isLiteralExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { bare, writeTargets } from '../object-reference/places.js';
import { Reader, within } from '../source-types.js';
import { calledWrites, elementsOf, type Runs } from './called-writes.js';
import type { NamedPlace, PlacesOf } from './named-places.js';
import { ASSIGNS } from './uses.js';

const calledReplacements = calledWrites((n, fn, placesOf, reader) => [
  ...assigned(n, fn, placesOf, reader),
  ...filled(n, placesOf),
]);

export const placesReplacedBy = (
  n: Node,
  placesOf: PlacesOf,
  reader: Reader,
): readonly NamedPlace[] => [...filled(n, placesOf), ...calledReplacements(n, placesOf, reader)];

function assigned(n: Node, fn: Runs, placesOf: PlacesOf, reader: Reader): readonly NamedPlace[] {
  const isPlain = isBinaryExpression(n) && ASSIGNS.has(n.operatorToken.kind);
  if (isPlain && isNumber(n.right)) return [];
  const targets = writeTargets(n);
  const moved: { readonly movesElsewhere?: true; readonly inPlace?: true } = {
    ...(targets.length > 1 && isBinaryExpression(n) && isArrayLiteralExpression(bare(n.right))
      ? { movesElsewhere: true }
      : {}),
    ...(isPlain ? {} : { inPlace: true }),
  };
  const found = targets.flatMap((t) => {
    const place = bare(t);
    if (isIdentifier(place)) return outerVariable(place, fn, reader);
    if (!isPropertyAccessExpression(place) && !isElementAccessExpression(place)) return [];
    const holds = !isPlain || reader.typeOf(place) === undefined || reader.isObject(place);
    return holds ? placesOf(place) : [];
  });
  return found.map((p) => ({ ...p, ...moved }));
}

export function outerVariable(id: Identifier, fn: Runs, reader: Reader): readonly NamedPlace[] {
  const declared = reader.declOf(id.text, id);
  if (declared === undefined || within(declared, fn)) return [];
  return [{ root: id.text, declared, steps: [] }];
}

function filled(n: Node, placesOf: PlacesOf): readonly NamedPlace[] {
  if (!isCallExpression(n) || !isPropertyAccessExpression(n.expression)) return [];
  const { name, expression } = n.expression;
  return name.text === 'fill' ? elementsOf(placesOf(expression)) : [];
}

function isNumber(value: Expression): boolean {
  const e = bare(value);
  return (
    isLiteralExpression(e) ||
    isPrefixUnaryExpression(e) ||
    (isBinaryExpression(e) &&
      e.operatorToken.kind >= SyntaxKind.LessThanToken &&
      e.operatorToken.kind <= SyntaxKind.CaretToken)
  );
}
