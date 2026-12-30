// Implements: Rule 8.8 (docs/language-design.md; traced in reqs/).
import type {
  CallExpression,
  Expression,
  Node,
  SourceFile,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isBinaryExpression,
  isCallExpression,
  isForStatement,
  isIdentifier,
  isPropertyAccessExpression,
  isVariableDeclaration,
  isVariableDeclarationList,
  isVariableStatement,
} from 'typescript/ast/is';
import { aliasedCall } from '../new-object.js';
import { bare, writeTargets } from '../object-reference/places.js';
import { Reader, eachOwn, loopsAround, within } from '../source-types.js';
import { placesThroughChain } from './chain-names.js';
import { mayMixInAnObject } from './mixes-in-an-object.js';
import { losesItsObject, mayBeInside, namedPlaces, THIS, type NamedPlace } from './named-places.js';
import { isReplacedByItsIndex } from './replaced-by-index.js';
import { placesReplacedBy } from './replaces.js';
import { inEachClass, isAClass, staticFieldOf } from './static-places.js';
import {
  ASSIGNS,
  eachRunBy,
  objectsWrittenAround,
  ownerOf,
  usesOfDeclared,
  type Fn,
} from './uses.js';

export interface Replacing {
  readonly node: Node;
  readonly leavesACopy: boolean;
  readonly isInItsChain: boolean;
}

export function replacedWhileNamed(
  decl: VariableDeclaration,
  from: Expression,
  body: Node,
  reader: Reader,
  isObject: (e: Expression) => boolean,
): readonly Replacing[] {
  const { sourceFile } = reader;
  const places = placesThroughChain(decl, from, (e) => namedPlaces(e, reader, isObject));
  const placesOf = (e: Expression): readonly NamedPlace[] =>
    namedPlaces(e, reader, isObject, { declared: decl, places });
  const losing = (replaced: readonly NamedPlace[]): readonly NamedPlace[] =>
    replaced.filter((r) => places.some((named) => losesItsObject(named, r, reader)));
  const uses = places.length === 0 ? [] : usesOfDeclared(decl, regionOf(decl), sourceFile);
  const aliased = aliasedCall(decl);
  const chain = aliased && chainBefore(aliased.call);
  if (places.length === 0 || (uses.length === 0 && chain === undefined)) return [];
  const list = decl.parent;
  const isNamedOnce = (l: Node): boolean =>
    !within(decl, l) || (isForStatement(l) && l.initializer === list);
  const loops = (t: Node): Node[] => loopsAround(t, body).filter(isNamedOnce);
  const isUsedAfter = (t: Node): boolean =>
    uses.some(
      (u) =>
        u.getStart(sourceFile) >= t.end || (!within(u, list) && loops(t).some((l) => within(u, l))),
    );
  const isItself = (x: Expression): boolean => {
    const id = bare(x);
    return isIdentifier(id) && uses.includes(id);
  };
  const assigns = (t: Node): boolean => {
    const isPlain = isBinaryExpression(t) && ASSIGNS.has(t.operatorToken.kind);
    const replaced = (x: Expression): readonly NamedPlace[] =>
      isPlain ? placesOf(x) : placesOf(x).map((p) => ({ ...p, inPlace: true }));
    return writeTargets(t).some(
      (x) =>
        !isItself(x) && losing(replaced(x)).length > 0 && (isPlain || mayMixInAnObject(x, reader)),
    );
  };
  const isBefore = (at: Node): boolean =>
    aliased === undefined
      ? at.getStart(sourceFile) < decl.end
      : at.getStart(sourceFile) < aliased.call.getStart(sourceFile) ||
        at.end <= aliased.argument.end;
  const out = new Map<Node, Replacing>();
  const check = (t: Node, at: Node): void => {
    if (out.has(at) || isBefore(at)) return;
    const isInItsChain = chain !== undefined && within(at, chain);
    const isAssigned = assigns(t);
    const called = losing(placesReplacedBy(t, placesOf, reader));
    if ((!isAssigned && called.length === 0) || !(isInItsChain || isUsedAfter(at))) return;
    const isSwapped = isAssigned && isBinaryExpression(t) && isArrayLiteralExpression(bare(t.left));
    const isKeptElsewhere = isSwapped || called.some((p) => p.movesElsewhere === true);
    out.set(at, {
      node: at,
      leavesACopy: !isKeptElsewhere && !(isAssigned && t === at) && !isInItsChain,
      isInItsChain,
    });
  };
  eachOwn(body, (t) => {
    check(t, t);
    eachRunBy(t, reader, (u) => check(u, t));
  });
  return [...out.values()];
}

function chainBefore(call: CallExpression): CallExpression | undefined {
  if (!isPropertyAccessExpression(call.expression)) return undefined;
  const receiver = bare(call.expression.expression);
  return isCallExpression(receiver) ? receiver : undefined;
}

function regionOf(decl: VariableDeclaration): Node {
  const region = decl.parent.parent;
  return isVariableDeclarationList(decl.parent) && isVariableStatement(region)
    ? region.parent
    : region;
}

export function canBeHeldApart(
  decl: VariableDeclaration,
  from: Expression,
  sourceFile: SourceFile,
): boolean {
  const body = (ownerOf(decl) as Fn | undefined)?.body;
  if (body === undefined) return false;
  const reader = new Reader(sourceFile);
  const isObject = (e: Expression): boolean => reader.isObject(e);
  const replacing = replacedWhileNamed(decl, from, body, reader, isObject);
  const isLeft = isReplacedByItsIndex(from, sourceFile);
  if ((replacing.length === 0 && !isLeft) || !replacing.every((r) => r.leavesACopy)) return false;
  const places = placesThroughChain(decl, from, (e) => namedPlaces(e, reader, isObject));
  const written = objectsWrittenAround(decl, sourceFile);
  if (isLeft && written.length === 0) return true;
  const isKept = isLeft ? isOfAVariable : isOfTheModule;
  if (!places.every((p) => isKept(p) || isOfAStaticField(p, sourceFile))) return false;
  return written.every((w) => {
    const into = namedPlaces(w, reader, isObject, { declared: decl, places });
    return (
      into.length > 0 &&
      !into.some(
        (p) =>
          !isAClass(p, sourceFile) && places.some((named) => mayBeInside(named, p, sourceFile)),
      )
    );
  });
}

const isOfAVariable = ({ declared }: NamedPlace): boolean =>
  declared !== undefined && isVariableDeclaration(declared);

const isOfTheModule = (place: NamedPlace): boolean =>
  isOfAVariable(place) && ownerOf(place.declared!) === undefined;

const isOfAStaticField = (place: NamedPlace, sourceFile: SourceFile): boolean =>
  inEachClass(place, THIS, sourceFile).every((p) => staticFieldOf(p, sourceFile) !== undefined);
