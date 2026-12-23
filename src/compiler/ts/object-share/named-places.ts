// Implements: Rule 8.25 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type { CallExpression, Expression, ForOfStatement, Identifier } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isForOfStatement,
  isIdentifier,
  isNumericLiteral,
  isPropertyAccessExpression,
  isVariableDeclaration,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import { newObject } from '../new-object.js';
import { CHOICES, sameObjectOf } from '../object-reference/origins.js';
import { bare } from '../object-reference/places.js';
import type { Reader } from '../source-types.js';
import type { Step } from './uses.js';

export interface NamedPlace {
  readonly root: string;
  readonly steps: readonly Step[];
  readonly orDeeper?: true;
}

type IsObject = (e: Expression) => boolean;

const MAX_NAMES = 8;

export function namedPlaces(
  e: Expression,
  reader: Reader,
  isObject: IsObject,
  depth = 0,
): readonly NamedPlace[] {
  const within = (x: Expression): readonly NamedPlace[] => namedPlaces(x, reader, isObject, depth);
  const at = bare(e);
  if (at.kind === SyntaxKind.ThisKeyword || at.kind === SyntaxKind.SuperKeyword)
    return [{ root: 'this', steps: [] }];
  if (isIdentifier(at)) return placesOfName(at, reader, isObject, depth);
  if (isPropertyAccessExpression(at)) return deeper(within(at.expression), at.name.text);
  if (isElementAccessExpression(at)) {
    const index = bare(at.argumentExpression);
    return deeper(within(at.expression), isNumericLiteral(index) ? Number(index.text) : undefined);
  }
  if (isConditionalExpression(at)) return [...within(at.whenTrue), ...within(at.whenFalse)];
  if (isBinaryExpression(at)) {
    const last = within(at.right);
    if (CHOICES.has(at.operatorToken.kind)) return [...within(at.left), ...last];
    return at.operatorToken.kind === SyntaxKind.CommaToken ? last : [];
  }
  return isCallExpression(at) ? placesOfCall(at, reader, isObject, within) : [];
}

const deeper = (places: readonly NamedPlace[], step: Step): readonly NamedPlace[] =>
  places.map((p) => (p.orDeeper === true ? p : { ...p, steps: [...p.steps, step] }));

function placesOfName(
  id: Identifier,
  reader: Reader,
  isObject: IsObject,
  depth: number,
): readonly NamedPlace[] {
  const itself = [{ root: id.text, steps: [] }];
  const d = depth < MAX_NAMES ? reader.declOf(id.text, id) : undefined;
  if (d === undefined || !isVariableDeclaration(d) || !isIdentifier(d.name)) return itself;
  const list = d.parent;
  const forOf = isVariableDeclarationList(list) && isForOfStatement(list.parent);
  const from = forOf ? (list.parent as ForOfStatement).expression : d.initializer;
  if (from === undefined || !(forOf || isObject(from))) return itself;
  const places = namedPlaces(from, reader, isObject, depth + 1);
  if (places.length === 0) return itself;
  return forOf ? deeper(places, undefined) : places;
}

function placesOfCall(
  call: CallExpression,
  reader: Reader,
  isObject: IsObject,
  within: (x: Expression) => readonly NamedPlace[],
): readonly NamedPlace[] {
  const same = sameObjectOf(call, reader.sourceFile);
  if (same !== undefined) return within(same);
  if (newObject(call, reader)) return [];
  const receiver = isPropertyAccessExpression(call.expression) ? [call.expression.expression] : [];
  return [...receiver, ...call.arguments]
    .filter(isObject)
    .flatMap(within)
    .map((p) => ({ ...p, orDeeper: true }));
}

const sameStep = (a: Step, b: Step): boolean =>
  typeof a === 'string' || typeof b === 'string'
    ? a === b
    : a === undefined || b === undefined || a === b;

export const onOnePath = (a: NamedPlace, b: NamedPlace): boolean =>
  a.root === b.root &&
  a.steps.every((step, i) => i >= b.steps.length || sameStep(step, b.steps[i]));

export const holdsPlace = (outer: NamedPlace, inner: NamedPlace, orSelf: boolean): boolean =>
  onOnePath(outer, inner) &&
  (outer.steps.length < inner.steps.length ||
    (orSelf && outer.steps.length === inner.steps.length));
