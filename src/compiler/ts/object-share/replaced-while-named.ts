// Implements: Rule 8.8 (docs/language-design.md; traced in reqs/).
import type {
  BinaryExpression,
  Expression,
  Node,
  SourceFile,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isBinaryExpression,
  isIdentifier,
  isOmittedExpression,
  isVariableDeclaration,
  isVariableDeclarationList,
  isVariableStatement,
} from 'typescript/ast/is';
import { bare } from '../object-reference/places.js';
import { Reader, eachOwn, loopsAround, within } from '../source-types.js';
import { losesItsObject, mayBeInside, namedPlaces, type NamedPlace } from './named-places.js';
import { placesReplacedBy } from './replaces.js';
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
}

export function replacedWhileNamed(
  decl: VariableDeclaration,
  from: Expression,
  body: Node,
  reader: Reader,
  isObject: (e: Expression) => boolean,
): readonly Replacing[] {
  const { sourceFile } = reader;
  const placesOf = (e: Expression): readonly NamedPlace[] => namedPlaces(e, reader, isObject);
  const places = placesOf(from);
  const losing = (replaced: readonly NamedPlace[]): readonly NamedPlace[] =>
    replaced.filter((r) => places.some((named) => losesItsObject(named, r, reader)));
  const uses = places.length === 0 ? [] : usesOfDeclared(decl, regionOf(decl), sourceFile);
  if (uses.length === 0) return [];
  const loops = (t: Node): Node[] => loopsAround(t, body).filter((l) => !within(decl, l));
  const isUsedAfter = (t: Node): boolean =>
    uses.some((u) => u.getStart(sourceFile) >= t.end || loops(t).some((l) => within(u, l)));
  const isItself = (x: Expression): boolean => {
    const id = bare(x);
    return isIdentifier(id) && uses.includes(id);
  };
  const assigns = (t: Node): boolean => {
    if (!isBinaryExpression(t) || !ASSIGNS.has(t.operatorToken.kind)) return false;
    const left = bare(t.left);
    const targets = isArrayLiteralExpression(left) ? left.elements : [left];
    return targets.some(
      (x) => !isOmittedExpression(x) && !isItself(x) && losing(placesOf(x)).length > 0,
    );
  };
  const out = new Map<Node, Replacing>();
  const check = (t: Node, at: Node): void => {
    if (out.has(at) || at.getStart(sourceFile) < decl.end) return;
    const isAssigned = assigns(t);
    const called = losing(placesReplacedBy(t, placesOf, reader));
    if ((!isAssigned && called.length === 0) || !isUsedAfter(at)) return;
    const isSwapped = isAssigned && isArrayLiteralExpression(bare((t as BinaryExpression).left));
    const isKeptElsewhere = isSwapped || called.some((p) => p.movesElsewhere === true);
    out.set(at, { node: at, leavesACopy: !isKeptElsewhere && !(isAssigned && t === at) });
  };
  eachOwn(body, (t) => {
    check(t, t);
    eachRunBy(t, reader, (u) => check(u, t));
  });
  return [...out.values()];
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
  if (replacing.length === 0 || !replacing.every((r) => r.leavesACopy)) return false;
  const places = namedPlaces(from, reader, isObject);
  const written = objectsWrittenAround(decl, sourceFile);
  if (!places.every(isOfTheModule))
    return written.length === 0 && places.every(({ declared }) => isVariableOf(declared, decl));
  return written.every((w) => {
    const into = namedPlaces(w, reader, isObject);
    return into.length > 0 && !into.some((p) => places.some((named) => mayBeInside(named, p)));
  });
}

const isVariableOf = (declared: Node | undefined, decl: VariableDeclaration): boolean =>
  declared !== undefined && isVariableDeclaration(declared) && ownerOf(declared) === ownerOf(decl);

const isOfTheModule = ({ declared }: NamedPlace): boolean =>
  declared !== undefined && isVariableDeclaration(declared) && ownerOf(declared) === undefined;
