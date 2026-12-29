// Implements: Rule 8.8 (docs/language-design.md; traced in reqs/).
import type { Expression, Node, SourceFile, VariableDeclaration } from 'typescript/ast';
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
  readonly isByCall: boolean;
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
  const loses = (replaced: readonly NamedPlace[]): boolean =>
    replaced.some((r) => places.some((named) => losesItsObject(named, r, reader)));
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
    return targets.some((x) => !isOmittedExpression(x) && !isItself(x) && loses(placesOf(x)));
  };
  const out = new Map<Node, Replacing>();
  const check = (t: Node, at: Node): void => {
    if (out.has(at) || at.getStart(sourceFile) < decl.end) return;
    const isDirect = assigns(t);
    if (!isDirect && !loses(placesReplacedBy(t, placesOf, reader))) return;
    if (isUsedAfter(at)) out.set(at, { node: at, isByCall: t !== at || !isDirect });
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
  if (replacing.length === 0 || !replacing.every((r) => r.isByCall)) return false;
  const places = namedPlaces(from, reader, isObject);
  const written = objectsWrittenAround(decl, sourceFile);
  if (!places.every(isOfTheModule)) return written.length === 0;
  return written.every((w) => {
    const into = namedPlaces(w, reader, isObject);
    return into.length > 0 && !into.some((p) => places.some((named) => mayBeInside(named, p)));
  });
}

const isOfTheModule = ({ declared }: NamedPlace): boolean =>
  declared !== undefined && isVariableDeclaration(declared) && ownerOf(declared) === undefined;
