// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import type { Expression, Identifier, Node, SourceFile } from 'typescript/ast';
import {
  isBlock,
  isConditionalExpression,
  isElementAccessExpression,
  isIdentifier,
  isIfStatement,
  isIterationStatement,
  isPropertyAccessExpression,
  isReturnStatement,
  isThrowStatement,
} from 'typescript/ast/is';
import { breaksOut, continuesIn } from '../fallthrough.js';
import { bare, writeTargets } from '../object-reference/places.js';
import { calledWrites } from '../object-share/called-writes.js';
import {
  losesItsObject,
  namedPlaces,
  underneath,
  type NamedPlace,
  type PlacesOf,
} from '../object-share/named-places.js';
import { outerVariable } from '../object-share/replaces.js';
import { Reader } from '../source-types.js';
import { dividesInteger, isArithmeticWrite, type ReadAt } from './read-order.js';

type VariableWritten = (id: Identifier) => readonly NamedPlace[];

const assigned = (n: Node, placesOf: PlacesOf, variable: VariableWritten): readonly NamedPlace[] =>
  writeTargets(n).flatMap((target) => {
    const place = bare(target);
    if (isIdentifier(place)) return variable(place);
    return isPropertyAccessExpression(place) || isElementAccessExpression(place)
      ? placesOf(place)
      : [];
  });

const calledAssignments = calledWrites((n, fn, placesOf, reader) =>
  assigned(n, placesOf, (id) => outerVariable(id, fn, reader)),
);

export type Changes = (regions: readonly Node[], read?: ReadAt) => boolean;

export function changesBefore(read: Expression, sourceFile: SourceFile): Changes {
  const reader = new Reader(sourceFile);
  const placesOf: PlacesOf = (e) => namedPlaces(e, reader, (x) => reader.isObject(x));
  const variable: VariableWritten = (id) => {
    const declared = reader.declOf(id.text, id);
    return declared === undefined ? [] : [{ root: id.text, declared, steps: [] }];
  };
  const fields: string[] = [];
  let root = bare(read);
  for (; isPropertyAccessExpression(root); root = bare(root.expression))
    fields.unshift(root.name.text);
  const declared = isIdentifier(root) ? reader.declOf(root.text, root) : undefined;
  const objects = fields.length === 0 ? [] : placesOf(root);
  const changes = (written: NamedPlace): boolean => {
    if (written.steps.length === 0 && written.orDeeper !== true)
      return written.declared !== undefined && written.declared === declared;
    return objects.some(
      (object) =>
        (written.orDeeper === true ||
          object.orDeeper === true ||
          written.steps.length > object.steps.length) &&
        losesItsObject(underneath(object, { steps: fields }), written, reader),
    );
  };
  return (regions, readAs) => {
    const keepsTag = (n: Node): boolean =>
      readAs?.oneNumber === true && isArithmeticWrite(n) && !dividesInteger(n, readAs);
    const written = (n: Node): readonly NamedPlace[] => [
      ...(keepsTag(n) ? [] : assigned(n, placesOf, variable)),
      ...calledAssignments(n, placesOf, reader),
    ];
    const visit = (n: Node, runsAgain: boolean): boolean => {
      if (n.getStart(sourceFile) >= read.end && !runsAgain) return false;
      const again = runsAgain || (isIterationStatement(n, false) && encloses(n, read));
      return (
        ((again || n.end <= read.getStart(sourceFile)) && written(n).some(changes)) ||
        n.forEachChild(
          (child) => (again || !isArmThatMissesTheRead(child, n, read)) && visit(child, again),
        ) === true
      );
    };
    return regions.some((region) => visit(region, false));
  };
}

const encloses = (outer: Node, inner: Node): boolean =>
  outer.pos <= inner.pos && inner.end <= outer.end;

function isArmThatMissesTheRead(child: Node, n: Node, read: Node): boolean {
  const arms = armsOf(n);
  if (!arms.includes(child) || encloses(child, read)) return false;
  return alwaysLeavesTheFunction(child) || arms.some((arm) => encloses(arm, read));
}

function armsOf(n: Node): readonly Node[] {
  if (isConditionalExpression(n)) return [n.whenTrue, n.whenFalse];
  if (!isIfStatement(n)) return [];
  return n.elseStatement === undefined ? [n.thenStatement] : [n.thenStatement, n.elseStatement];
}

function alwaysLeavesTheFunction(arm: Node): boolean {
  const last = isBlock(arm) ? arm.statements.at(-1) : arm;
  const endsInAnExit = last !== undefined && (isReturnStatement(last) || isThrowStatement(last));
  return endsInAnExit && !breaksOut(arm, undefined) && !continuesIn(arm, undefined);
}
