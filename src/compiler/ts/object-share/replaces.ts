// Implements: Rule 8.25 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type {
  BindingElement,
  Expression,
  Identifier,
  Node,
  ParameterDeclaration,
  PropertyAccessExpression,
  PropertyDeclaration,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isBinaryExpression,
  isBindingElement,
  isCallExpression,
  isConstructorDeclaration,
  isElementAccessExpression,
  isIdentifier,
  isLiteralExpression,
  isNewExpression,
  isObjectBindingPattern,
  isParameterDeclaration,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isSpreadElement,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { newObject } from '../new-object.js';
import { CALLBACK_METHODS } from '../object-reference/callback-methods.js';
import { calleesOf, type Call, type Callee } from '../object-reference/callees.js';
import { functionsRunAsACallback } from '../object-reference/held-functions.js';
import { fieldsMade, gettersNamed, mayRun, type Running } from '../object-reference/members.js';
import { bare, writeTargets } from '../object-reference/places.js';
import { ownerOfThis } from '../object-reference/this-owner.js';
import { writesArgument } from '../object-reference/written.js';
import { nodeRunTable } from '../source-file/run-state.js';
import { Reader, within } from '../source-types.js';
import { isOfTheReceiver, isOutOfSight, isStored } from './held-this.js';
import {
  SOME_OBJECT,
  THIS,
  namedPlaces,
  underneath,
  type NamedPlace,
  type PlacesOf,
} from './named-places.js';
import { ASSIGNS } from './uses.js';

type Runs = Callee | Running | PropertyDeclaration;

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
  readonly replaced: readonly NamedPlace[];
  readonly edges: readonly Edge[];
}

const REPLACED = nodeRunTable<Runs, readonly NamedPlace[]>();
const MAX_PLACES = 32;

export function placesReplacedBy(
  n: Node,
  placesOf: PlacesOf,
  reader: Reader,
): readonly NamedPlace[] {
  return [
    ...filled(n, placesOf),
    ...edgesOf(n, placesOf, reader)
      .flatMap((e) => inTermsOfTheCall(e, replacedIn(e.callee)))
      .map((p) => (isOutOfSight(p, n) ? { ...p, root: SOME_OBJECT } : p)),
  ];
}

function replacedIn(fn: Runs): readonly NamedPlace[] {
  const known = REPLACED.get(fn);
  if (known !== undefined) return known;
  const bodies = new Map<Runs, Body>();
  const reach = (f: Runs): void => {
    if (bodies.has(f) || REPLACED.has(f)) return;
    const body = bodyOf(f);
    bodies.set(f, body);
    body.edges.forEach((e) => reach(e.callee));
  };
  reach(fn);
  const found = new Map<Runs, readonly NamedPlace[]>();
  const of = (f: Runs): readonly NamedPlace[] => REPLACED.get(f) ?? found.get(f) ?? [];
  for (let changed = true; changed;) {
    changed = false;
    for (const [f, { replaced, edges }] of bodies) {
      const now = distinct(
        [...replaced, ...edges.flatMap((e) => inTermsOfTheCall(e, of(e.callee)))].flatMap((p) =>
          seenFromOutside(p, f),
        ),
      );
      if (keyOf(now) === keyOf(of(f))) continue;
      found.set(f, now);
      changed = true;
    }
  }
  for (const f of bodies.keys()) REPLACED.set(f, of(f));
  return of(fn);
}

const keyOfPlace = ({ root, declared, steps, orDeeper, movesElsewhere }: NamedPlace): string =>
  JSON.stringify([root, declared?.pos, steps.map((s) => s ?? null), orDeeper, movesElsewhere]);

const keyOf = (places: readonly NamedPlace[]): string => places.map(keyOfPlace).sort().join();

function distinct(places: readonly NamedPlace[]): readonly NamedPlace[] {
  const byKey = new Map(places.map((p) => [keyOfPlace(p), p]));
  if (byKey.size <= MAX_PLACES) return [...byKey.values()];
  return distinctRoots([...byKey.values()]);
}

function distinctRoots(places: readonly NamedPlace[]): readonly NamedPlace[] {
  const whole = places.map((p): NamedPlace =>
    p.steps.length === 0 ? p : { ...p, steps: [], orDeeper: true },
  );
  return [...new Map(whole.map((p) => [keyOfPlace(p), p])).values()];
}

function seenFromOutside(p: NamedPlace, fn: Runs): readonly NamedPlace[] {
  const d = p.declared;
  if (d === undefined || isOfAThis(p) || !within(d, fn)) return [p];
  if (isParameterDeclaration(d)) return d.parent === fn ? [p] : [];
  const made =
    isVariableDeclaration(d) &&
    (d.initializer === undefined || newObject(d.initializer, new Reader(fn.getSourceFile())));
  return made ? [] : everythingGivenTo(fn);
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
  replaced: readonly NamedPlace[],
): readonly NamedPlace[] {
  return replaced.flatMap((p) => {
    const at = parametersOf(callee).findIndex((q) => q === p.declared);
    if (at >= 0) return (taken.get(at) ?? []).map((outer) => underneath(outer, p));
    if (p.root !== THIS) return [p];
    if (p.declared === callee || isOfTheReceiver(callee, field, p.declared))
      return receiver.map((outer) => underneath(outer, p));
    return isStored(callee) ? [{ ...p, root: SOME_OBJECT }] : [p];
  });
}

function bodyOf(fn: Runs): Body {
  const reader = new Reader(fn.getSourceFile());
  const placesOf: PlacesOf = (e) => namedPlaces(e, reader, (x) => reader.isObject(x));
  const replaced: NamedPlace[] = [];
  const edges: Edge[] = [];
  const visit = (n: Node): void => {
    replaced.push(...assigned(n, fn, placesOf, reader), ...filled(n, placesOf));
    if (runsAnUnknownFunction(n, reader)) replaced.push(...everythingGivenTo(fn));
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
  return { replaced: replaced.filter((p) => !ofTheNewObject(p)), edges };
}

function assigned(n: Node, fn: Runs, placesOf: PlacesOf, reader: Reader): readonly NamedPlace[] {
  if (!isBinaryExpression(n) || !ASSIGNS.has(n.operatorToken.kind) || isNumber(n.right)) return [];
  const targets = writeTargets(n);
  const moved: { readonly movesElsewhere?: true } =
    targets.length > 1 && isArrayLiteralExpression(bare(n.right)) ? { movesElsewhere: true } : {};
  const found = targets.flatMap((t) => {
    const place = bare(t);
    if (isIdentifier(place)) return outerVariable(place, fn, reader);
    if (!isPropertyAccessExpression(place) && !isElementAccessExpression(place)) return [];
    return reader.typeOf(place) === undefined || reader.isObject(place) ? placesOf(place) : [];
  });
  return found.map((p) => ({ ...p, ...moved }));
}

function outerVariable(id: Identifier, fn: Runs, reader: Reader): readonly NamedPlace[] {
  const declared = reader.declOf(id.text, id);
  if (declared === undefined || within(declared, fn)) return [];
  return [{ root: id.text, declared, steps: [] }];
}

function filled(n: Node, placesOf: PlacesOf): readonly NamedPlace[] {
  if (!isCallExpression(n) || !isPropertyAccessExpression(n.expression)) return [];
  const { name, expression } = n.expression;
  return name.text === 'fill' ? elementsOf(placesOf(expression)) : [];
}

const elementsOf = (arrays: readonly NamedPlace[]): readonly NamedPlace[] =>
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
    ...mayRun(n.expression, name, 'get', reader),
    ...mayRun(n.expression, name, 'set', reader),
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
  const pattern = element.parent;
  const key = element.propertyName ?? element.name;
  if (!isObjectBindingPattern(pattern) || key === undefined || !isIdentifier(key)) return [];
  const from = isVariableDeclaration(pattern.parent) ? pattern.parent.initializer : undefined;
  const running =
    from === undefined
      ? gettersNamed(key.text, reader.sourceFile)
      : mayRun(from, key.text, 'get', reader);
  const receiver =
    from === undefined
      ? [{ root: SOME_OBJECT, steps: [], orDeeper: true as const }]
      : placesOf(from);
  return running.map((f) => ({ callee: f, taken: new Map(), receiver }));
}
