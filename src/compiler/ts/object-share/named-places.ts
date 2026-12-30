// Implements: Rule 8.25 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type {
  CallExpression,
  Expression,
  ForOfStatement,
  Identifier,
  Node,
  SourceFile,
} from 'typescript/ast';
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
import { CHOICES } from '../object-reference/origins.js';
import { bare } from '../object-reference/places.js';
import { ownerOfThis } from '../object-reference/this-owner.js';
import type { Reader } from '../source-types.js';
import { objectGivenBackBy } from './given-back.js';
import { partsThatMayBe } from './held-this.js';
import { inEachClass, placeOfStaticSuper } from './static-places.js';
import type { Step } from './uses.js';

export interface NamedPlace {
  readonly root: string;
  readonly declared?: Node;
  readonly steps: readonly Step[];
  readonly orDeeper?: true;
  readonly movesElsewhere?: true;
  readonly inPlace?: true;
  readonly numberAt?: readonly Step[];
}

export interface KnownName {
  readonly declared: Node;
  readonly places: readonly NamedPlace[];
}

type IsObject = (e: Expression) => boolean;

export type PlacesOf = (e: Expression) => readonly NamedPlace[];

export const THIS = 'this';
export const SOME_OBJECT = 'an object that a held function names';
const ANY_ROOT = '*';
const MAX_NAMES = 8;
export const MAX_STEPS = 16;

export function namedPlaces(
  e: Expression,
  reader: Reader,
  isObject: IsObject,
  known?: KnownName,
  depth = 0,
): readonly NamedPlace[] {
  const within = (x: Expression): readonly NamedPlace[] =>
    namedPlaces(x, reader, isObject, known, depth);
  const at = bare(e);
  if (at.kind === SyntaxKind.ThisKeyword || at.kind === SyntaxKind.SuperKeyword)
    return [{ root: THIS, declared: ownerOfThis(at), steps: [] }];
  if (isIdentifier(at)) return placesOfName(at, reader, isObject, known, depth);
  if (isPropertyAccessExpression(at)) return deeper(holdersOf(at.expression, within), at.name.text);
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

function holdersOf(
  e: Expression,
  within: (x: Expression) => readonly NamedPlace[],
): readonly NamedPlace[] {
  const base = e.kind === SyntaxKind.SuperKeyword ? placeOfStaticSuper(e) : undefined;
  return base === undefined ? within(e) : [base];
}

export const deeper = (places: readonly NamedPlace[], step: Step): readonly NamedPlace[] =>
  places.map((p) => underneath(p, { steps: [step] }));

export function underneath(
  outer: NamedPlace,
  inner: Omit<NamedPlace, 'root' | 'declared'>,
): NamedPlace {
  const moves = {
    ...(inner.movesElsewhere === true ? { movesElsewhere: true as const } : {}),
    ...(inner.inPlace === true ? { inPlace: true as const } : {}),
    ...(inner.numberAt === undefined ? {} : { numberAt: inner.numberAt }),
  };
  if (outer.orDeeper === true) return { ...outer, ...moves };
  const steps = [...outer.steps, ...inner.steps];
  const cut = steps.length > MAX_STEPS || inner.orDeeper === true;
  return {
    ...outer,
    steps: steps.slice(0, MAX_STEPS),
    ...(cut ? { orDeeper: true } : {}),
    ...moves,
  };
}

function placesOfName(
  id: Identifier,
  reader: Reader,
  isObject: IsObject,
  known: KnownName | undefined,
  depth: number,
): readonly NamedPlace[] {
  const d = reader.declOf(id.text, id);
  if (d !== undefined && d === known?.declared) return known.places;
  const itself = [{ root: id.text, ...(d === undefined ? {} : { declared: d }), steps: [] }];
  if (depth >= MAX_NAMES) return [{ root: ANY_ROOT, steps: [], orDeeper: true }];
  if (d === undefined || !isVariableDeclaration(d) || !isIdentifier(d.name)) return itself;
  const list = d.parent;
  const forOf = isVariableDeclarationList(list) && isForOfStatement(list.parent);
  const from = forOf ? (list.parent as ForOfStatement).expression : d.initializer;
  if (from === undefined || !(forOf || isObject(from))) return itself;
  const places = namedPlaces(from, reader, isObject, known, depth + 1);
  if (places.length === 0) return itself;
  return forOf ? deeper(places, undefined) : places;
}

function placesOfCall(
  call: CallExpression,
  reader: Reader,
  isObject: IsObject,
  within: (x: Expression) => readonly NamedPlace[],
): readonly NamedPlace[] {
  const same = objectGivenBackBy(call, reader);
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

const isSamePlaceOfThis = (a: NamedPlace, b: NamedPlace): boolean =>
  a.root === THIS && b.root === THIS && a.declared === b.declared;

function inSomeClass(
  a: NamedPlace,
  b: NamedPlace,
  sourceFile: SourceFile,
  holds: (a: NamedPlace, b: NamedPlace) => boolean,
): boolean {
  if (isSamePlaceOfThis(a, b)) return holds(a, b);
  const inClasses = (p: NamedPlace): readonly NamedPlace[] => inEachClass(p, THIS, sourceFile);
  return inClasses(a).some((p) => inClasses(b).some((q) => holds(p, q)));
}

const sameRoot = (a: NamedPlace, b: NamedPlace): boolean =>
  a.root === ANY_ROOT ||
  b.root === ANY_ROOT ||
  (a.root === b.root &&
    (a.declared === undefined || b.declared === undefined || a.declared === b.declared));

export const losesItsObject = (named: NamedPlace, replaced: NamedPlace, reader: Reader): boolean =>
  inSomeClass(named, replaced, reader.sourceFile, (p, q) => losesIt(p, q, reader));

function losesIt(named: NamedPlace, replaced: NamedPlace, reader: Reader): boolean {
  if (isThisOfAnother(replaced, named))
    return partsThatMayBe(named, replaced.declared, reader).some((part) =>
      losesBelow(part, replaced),
    );
  return sameRoot(named, replaced) && losesBelow(named, replaced);
}

export const isWholeVariable = ({ steps, orDeeper, declared }: NamedPlace): boolean =>
  steps.length === 0 &&
  orDeeper !== true &&
  declared !== undefined &&
  isVariableDeclaration(declared);

const isKnown = (p: NamedPlace): boolean => p.root !== ANY_ROOT && p.root !== SOME_OBJECT;

export const mayBeInside = (
  named: NamedPlace,
  written: NamedPlace,
  sourceFile: SourceFile,
): boolean => inSomeClass(named, written, sourceFile, isInside);

const isInside = (named: NamedPlace, written: NamedPlace): boolean =>
  !isKnown(named) ||
  !isKnown(written) ||
  (sameRoot(named, written) &&
    written.steps.every((s, i) => i >= named.steps.length || sameStep(s, named.steps[i])));

const isThisOfAnother = (p: NamedPlace, named: NamedPlace): boolean =>
  p.root === SOME_OBJECT ||
  (p.root === THIS && !(named.root === THIS && named.declared === p.declared));

function losesBelow(named: NamedPlace, replaced: NamedPlace): boolean {
  const [reach, below] = [replaced.steps.length, named.steps.length];
  if (!replaced.steps.every((step, i) => i >= below || sameStep(step, named.steps[i])))
    return false;
  if (replaced.inPlace === true && reach > below) return false;
  if (named.orDeeper === true) return true;
  if (replaced.numberAt?.every((at) => named.steps.some((s) => sameStep(s, at))) === false)
    return false;
  return replaced.orDeeper === true ? reach < below : reach <= below;
}
