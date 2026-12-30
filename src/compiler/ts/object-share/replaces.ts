// Implements: Rule 8.25 (docs/language-design.md; traced in reqs/).
import type { Identifier, Node } from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isBinaryExpression,
  isCallExpression,
  isElementAccessExpression,
  isIdentifier,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { bare, writeTargets } from '../object-reference/places.js';
import { Reader, within } from '../source-types.js';
import { calledWrites, elementsOf, type Runs } from './called-writes.js';
import { mayMixInAnObject } from './mixes-in-an-object.js';
import { isNumber } from './number-values.js';
import type { NamedPlace, PlacesOf } from './named-places.js';
import { ASSIGNS, stepsOf } from './uses.js';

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
  const putsANumber = !isPlain || isNumber(n.right);
  const targets = writeTargets(n);
  const isMoved =
    targets.length > 1 && isBinaryExpression(n) && isArrayLiteralExpression(bare(n.right));
  return targets.flatMap((t) => {
    const place = bare(t);
    if (putsANumber && !mayMixInAnObject(place, reader)) return [];
    if (isIdentifier(place))
      return outerVariable(place, fn, reader).map((p) =>
        moved(putsANumber ? { ...p, numberAt: [] } : p),
      );
    if (!isPropertyAccessExpression(place) && !isElementAccessExpression(place)) return [];
    const mayLoseAnObject =
      isPlain && (reader.typeOf(place) === undefined || reader.isObject(place));
    if (!mayLoseAnObject && !putsANumber && !mayMixInAnObject(place, reader)) return [];
    const isOfAnObject = mayLoseAnObject && !putsANumber;
    return placesOf(place).map((p) =>
      moved({
        ...p,
        ...(mayLoseAnObject ? {} : { inPlace: true }),
        ...(isOfAnObject ? {} : { numberAt: stepsOf(place).slice(-1) }),
      }),
    );
  });

  function moved(p: NamedPlace): NamedPlace {
    return isMoved ? { ...p, movesElsewhere: true } : p;
  }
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
