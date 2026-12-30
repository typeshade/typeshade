// Implements: Rule 7.10, Rule 8.25 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type {
  BindingElement,
  Node,
  ParameterDeclaration,
  PropertyAccessExpression,
  PropertyDeclaration,
} from 'typescript/ast';
import {
  isBinaryExpression,
  isBindingElement,
  isCallExpression,
  isConstructorDeclaration,
  isFunctionLike,
  isIdentifier,
  isNewExpression,
  isParameterDeclaration,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isSpreadElement,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { newObject } from '../new-object.js';
import { runsItsGetter, runsItsSetter } from '../object-reference.js';
import { CALLBACK_METHODS } from '../object-reference/callback-methods.js';
import { calleesOf, type Call, type Callee } from '../object-reference/callees.js';
import { functionsRunAsACallback } from '../object-reference/held-functions.js';
import { fieldsMade, mayRun, type Running } from '../object-reference/members.js';
import { bare } from '../object-reference/places.js';
import { ownerOfThis } from '../object-reference/this-owner.js';
import { writesArgument } from '../object-reference/written.js';
import { nodeRunTable, type NodeRunTable } from '../source-file/run-state.js';
import { Reader, within } from '../source-types.js';
import { gettersDestructured } from './destructured-getters.js';
import { isOfTheReceiver, isOutOfSight, isStored } from './held-this.js';
import {
  SOME_OBJECT,
  THIS,
  namedPlaces,
  underneath,
  type NamedPlace,
  type PlacesOf,
} from './named-places.js';

export type Runs = Callee | Running | PropertyDeclaration;

const parametersOf = (f: Runs): readonly ParameterDeclaration[] =>
  isPropertyDeclaration(f) ? [] : f.parameters;

const codeOf = (f: Runs): Node | undefined => (isPropertyDeclaration(f) ? f.initializer : f.body);

interface Edge {
  readonly callee: Runs;
  readonly taken: ReadonlyMap<number, readonly NamedPlace[]>;
  readonly receiver: readonly NamedPlace[];
  readonly field?: string;
}

interface Body {
  readonly own: readonly NamedPlace[];
  readonly edges: readonly Edge[];
}

type WritesOf = (n: Node, fn: Runs, placesOf: PlacesOf, reader: Reader) => readonly NamedPlace[];

type CalledWrites = (n: Node, placesOf: PlacesOf, reader: Reader) => readonly NamedPlace[];

const MAX_PLACES = 32;

export function calledWrites(writesOf: WritesOf): CalledWrites {
  const known = nodeRunTable<Runs, readonly NamedPlace[]>();
  return (n, placesOf, reader) =>
    edgesOf(n, placesOf, reader)
      .flatMap((e) => inTermsOfTheCall(e, writtenIn(e.callee, writesOf, known)))
      .map((p) => (isOutOfSight(p, n) ? { ...p, root: SOME_OBJECT } : p));
}

function writtenIn(
  fn: Runs,
  writesOf: WritesOf,
  known: NodeRunTable<Runs, readonly NamedPlace[]>,
): readonly NamedPlace[] {
  const settled = known.get(fn);
  if (settled !== undefined) return settled;
  const bodies = new Map<Runs, Body>();
  const reach = (f: Runs): void => {
    if (bodies.has(f) || known.has(f)) return;
    const body = bodyOf(f, writesOf);
    bodies.set(f, body);
    body.edges.forEach((e) => reach(e.callee));
  };
  reach(fn);
  const found = new Map<Runs, readonly NamedPlace[]>();
  const of = (f: Runs): readonly NamedPlace[] => known.get(f) ?? found.get(f) ?? [];
  for (let changed = true; changed;) {
    changed = false;
    for (const [f, { own, edges }] of bodies) {
      const now = distinct(
        [...own, ...edges.flatMap((e) => inTermsOfTheCall(e, of(e.callee)))].flatMap((p) =>
          seenFromOutside(p, f),
        ),
      );
      if (keyOf(now) === keyOf(of(f))) continue;
      found.set(f, now);
      changed = true;
    }
  }
  for (const f of bodies.keys()) known.set(f, of(f));
  return of(fn);
}

const keyOfPlace = (p: NamedPlace): string =>
  JSON.stringify([
    p.root,
    p.declared?.pos,
    p.steps.map((s) => s ?? null),
    p.orDeeper,
    p.movesElsewhere,
    p.inPlace,
    p.numberAt,
  ]);

const keyOf = (places: readonly NamedPlace[]): string => places.map(keyOfPlace).sort().join();

const distinct = (places: readonly NamedPlace[]): readonly NamedPlace[] => [
  ...limited(places.filter((p) => p.numberAt === undefined)),
  ...limited(places.filter((p) => p.numberAt !== undefined)),
];

const withoutRepeats = (places: readonly NamedPlace[]): readonly NamedPlace[] => [
  ...new Map(places.map((p) => [keyOfPlace(p), p])).values(),
];

function limited(places: readonly NamedPlace[]): readonly NamedPlace[] {
  const all = withoutRepeats(places);
  if (all.length <= MAX_PLACES) return all;
  const lists = withoutRepeats(all.map(atAnyIndex));
  return lists.length <= MAX_PLACES ? lists : distinctRoots(lists);
}

const atAnyIndex = (p: NamedPlace): NamedPlace =>
  p.numberAt !== undefined && typeof p.steps.at(-1) === 'number'
    ? { ...p, steps: [...p.steps.slice(0, -1), undefined], numberAt: [undefined] }
    : p;

function distinctRoots(places: readonly NamedPlace[]): readonly NamedPlace[] {
  const whole = places.map((p): NamedPlace =>
    p.steps.length === 0 ? p : { ...p, steps: [], orDeeper: true },
  );
  return withoutRepeats(whole);
}

function seenFromOutside(p: NamedPlace, fn: Runs): readonly NamedPlace[] {
  const d = p.declared;
  if (d === undefined || isOfAThis(p) || !within(d, fn)) return [p];
  if (isParameterDeclaration(d)) return d.parent === fn ? [p] : [];
  if (!isVariableDeclaration(d)) return everythingGivenTo(fn);
  const reader = new Reader(fn.getSourceFile());
  const isItsOwn =
    d.initializer === undefined ||
    newObject(d.initializer, reader) ||
    (isIdentifier(d.name) && !reader.isObject(d.name));
  return isItsOwn ? [] : everythingGivenTo(fn);
}

const everythingGivenTo = (fn: Runs): readonly NamedPlace[] => [
  { root: THIS, declared: ownerOfThis(codeOf(fn) ?? fn), steps: [], orDeeper: true },
  ...parametersOf(fn).map((q): NamedPlace => ({
    root: isIdentifier(q.name) ? q.name.text : '',
    declared: q,
    steps: [],
    orDeeper: true,
  })),
];

const isOfAThis = (p: NamedPlace): boolean => p.root === THIS || p.root === SOME_OBJECT;

function inTermsOfTheCall(
  { callee, taken, receiver, field }: Edge,
  written: readonly NamedPlace[],
): readonly NamedPlace[] {
  return written.flatMap((p) => {
    const at = parametersOf(callee).findIndex((q) => q === p.declared);
    if (at >= 0) return (taken.get(at) ?? []).map((outer) => underneath(outer, p));
    if (p.root !== THIS) return [p];
    if (p.declared === callee || isOfTheReceiver(callee, field, p.declared))
      return receiver.map((outer) => underneath(outer, p));
    return isStored(callee) ? [{ ...p, root: SOME_OBJECT }] : [p];
  });
}

function bodyOf(fn: Runs, writesOf: WritesOf): Body {
  const reader = new Reader(fn.getSourceFile());
  const placesOf: PlacesOf = (e) => namedPlaces(e, reader, (x) => reader.isObject(x));
  const own: NamedPlace[] = [];
  const edges: Edge[] = [];
  const isOfAField = isPropertyDeclaration(fn);
  const visit = (n: Node): void => {
    if (isOfAField && isFunctionLike(n)) return;
    own.push(...writesOf(n, fn, placesOf, reader));
    if (runsAnUnknownFunction(n, reader)) own.push(...everythingGivenTo(fn));
    edges.push(...edgesOf(n, placesOf, reader));
    n.forEachChild(visit);
  };
  for (const q of parametersOf(fn)) {
    if (!isIdentifier(q.name)) visit(q.name);
    if (q.initializer !== undefined) visit(q.initializer);
  }
  const code = codeOf(fn);
  if (code !== undefined) visit(code);
  const ofTheNewObject = (p: NamedPlace): boolean =>
    isConstructorDeclaration(fn) && p.root === THIS && p.declared === fn;
  return { own: own.filter((p) => !ofTheNewObject(p)), edges };
}

export const elementsOf = (arrays: readonly NamedPlace[]): readonly NamedPlace[] =>
  arrays.map((p) => underneath(p, { steps: [undefined] }));

function runsAnUnknownFunction(n: Node, reader: Reader): boolean {
  if (!isCallExpression(n)) return false;
  const callee = bare(n.expression);
  return (
    isIdentifier(callee) &&
    reader.declOf(callee.text, callee) !== undefined &&
    calleesOf(n).length === 0
  );
}

function edgesOf(n: Node, placesOf: PlacesOf, reader: Reader): readonly Edge[] {
  if (isPropertyAccessExpression(n)) return accessorEdges(n, placesOf, reader);
  if (isBindingElement(n)) return destructuredEdges(n, placesOf, reader);
  if (!isCallExpression(n) && !isNewExpression(n)) return [];
  const callee = bare(n.expression);
  const receiver =
    isPropertyAccessExpression(callee) && !isNewExpression(n)
      ? placesOf(callee.expression)
      : callee.kind === SyntaxKind.SuperKeyword
        ? placesOf(callee)
        : [];
  const taken = argumentsOf(n, placesOf, reader);
  const called: { readonly field?: string } = isPropertyAccessExpression(callee)
    ? { field: callee.name.text }
    : {};
  return [
    ...calleesOf(n).map((f): Edge => ({ callee: f, taken, receiver, ...called })),
    ...callbackEdges(n, placesOf),
    ...(isNewExpression(n) ? fieldsMade(callee) : []).map((f): Edge => ({
      callee: f,
      taken: new Map(),
      receiver: [],
    })),
  ];
}

function argumentsOf(
  call: Call,
  placesOf: PlacesOf,
  reader: Reader,
): ReadonlyMap<number, readonly NamedPlace[]> {
  const given = call.arguments ?? [];
  if (!given.some(isSpreadElement))
    return new Map(
      given.flatMap((a, i) =>
        writesArgument(call, i, reader.sourceFile) ? [[i, placesOf(a)]] : [],
      ),
    );
  const any = given
    .flatMap((a) => placesOf(isSpreadElement(a) ? a.expression : a))
    .map((p): NamedPlace => ({ ...p, orDeeper: true }));
  const most = Math.max(...calleesOf(call).map((f) => f.parameters.length), 0);
  return new Map(Array.from({ length: most }, (_, i) => [i, any]));
}

function callbackEdges(n: Call, placesOf: PlacesOf): readonly Edge[] {
  const callee = bare(n.expression);
  const [callback, start] = n.arguments ?? [];
  if (!isPropertyAccessExpression(callee) || callback === undefined) return [];
  if (!CALLBACK_METHODS.has(callee.name.text)) return [];
  const array = placesOf(callee.expression);
  const elements = elementsOf(array);
  const reduces = callee.name.text === 'reduce';
  const element = reduces ? 1 : 0;
  const taken = new Map([
    [element, elements],
    [element + 2, array],
  ]);
  if (reduces) taken.set(0, [...(start === undefined ? [] : placesOf(start)), ...elements]);
  return functionsRunAsACallback(callback).map((f) => ({ callee: f, taken, receiver: [] }));
}

function accessorEdges(
  n: PropertyAccessExpression,
  placesOf: PlacesOf,
  reader: Reader,
): readonly Edge[] {
  const name = n.name.text;
  const running = [
    ...(runsItsGetter(n) ? mayRun(n.expression, name, 'get', reader) : []),
    ...(runsItsSetter(n) ? mayRun(n.expression, name, 'set', reader) : []),
  ];
  if (running.length === 0) return [];
  const receiver = placesOf(n.expression);
  const { parent } = n;
  const value = isBinaryExpression(parent) && parent.left === n ? placesOf(parent.right) : [];
  return running.map((f) => ({ callee: f, taken: new Map([[0, value]]), receiver }));
}

function destructuredEdges(
  element: BindingElement,
  placesOf: PlacesOf,
  reader: Reader,
): readonly Edge[] {
  const { parent } = element.parent;
  const from = isVariableDeclaration(parent) ? parent.initializer : undefined;
  const receiver =
    from === undefined
      ? [{ root: SOME_OBJECT, steps: [], orDeeper: true as const }]
      : placesOf(from);
  return gettersDestructured(element, reader).map((f) => ({
    callee: f,
    taken: new Map(),
    receiver,
  }));
}
