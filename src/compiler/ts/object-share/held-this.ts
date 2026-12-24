// Implements: Rule 8.25 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type { ClassLikeDeclaration, Node, PropertyDeclaration, SourceFile } from 'typescript/ast';
import {
  findAncestor,
  isArrowFunction,
  isFunctionLike,
  isParameterDeclaration,
  isBinaryExpression,
  isBindingElement,
  isElementAccessExpression,
  isExpressionStatement,
  isObjectLiteralExpression,
  isStringLiteral,
  isCallExpression,
  isClassDeclaration,
  isClassElement,
  isClassLikeDeclaration,
  isIdentifier,
  isMethodDeclaration,
  isNewExpression,
  isParenthesizedExpression,
  isPrivateIdentifier,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isSpreadAssignment,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { extending, inStaticMember, lineOf, memberOf } from '../object-reference/class-lines.js';
import { ownerOfType } from '../object-reference/members.js';
import { bare } from '../object-reference/places.js';
import { ownerOfThis } from '../object-reference/this-owner.js';
import { fileRunTable } from '../source-file/run-state.js';
import type { Reader } from '../source-types.js';
import { elementType, type SourceType } from '../source-types/element-type.js';
import type { NamedPlace } from './named-places.js';
import type { Step } from './uses.js';

function holderOf(fn: Node): Node {
  let at = fn.parent;
  while (isParenthesizedExpression(at)) at = at.parent;
  return at;
}

export function isStored(fn: Node): boolean {
  if (!isArrowFunction(fn)) return false;
  const to = holderOf(fn);
  return !(isVariableDeclaration(to) || isCallExpression(to) || isNewExpression(to));
}

export function isOutOfSight({ declared }: NamedPlace, from: Node): boolean {
  if (declared === undefined) return false;
  if (!isParameterDeclaration(declared) && !isVariableDeclaration(declared)) return false;
  const holder = findAncestor(declared, isFunctionLike);
  return holder !== undefined && findAncestor(from, (n) => n === holder) === undefined;
}

export function isOfTheReceiver(
  fn: Node,
  field: string | undefined,
  owner: Node | undefined,
): boolean {
  if (field === undefined || owner === undefined || !isArrowFunction(fn)) return false;
  const to = holderOf(fn);
  const isOwnField =
    to === owner &&
    isPropertyDeclaration(to) &&
    !inStaticMember(fn) &&
    (isIdentifier(to.name) || isPrivateIdentifier(to.name)) &&
    to.name.text === field;
  const isSetOnThis =
    ownerOfThis(fn) === owner &&
    isBinaryExpression(to) &&
    to.operatorToken.kind === SyntaxKind.EqualsToken &&
    !inStaticMember(fn) &&
    isFieldOfThis(bare(to.left), field);
  return (isOwnField || isSetOnThis) && !isReadAsAValue(field, fn.getSourceFile());
}

export function isRunOnlyByItsName(fn: Node, field: string | undefined): boolean {
  if (!isArrowFunction(fn)) return false;
  const to = holderOf(fn);
  if (!isPropertyDeclaration(to) || !(isIdentifier(to.name) || isPrivateIdentifier(to.name)))
    return false;
  return to.name.text !== field && !isReadAsAValue(to.name.text, fn.getSourceFile());
}

const isFieldOfThis = (place: Node, field: string): boolean =>
  isPropertyAccessExpression(place) &&
  place.name.text === field &&
  bare(place.expression).kind === SyntaxKind.ThisKeyword;

interface ValuesRead {
  readonly names: ReadonlySet<string>;
  readonly any: boolean;
}

const VALUES_READ = fileRunTable<ValuesRead>();

function isReadAsAValue(field: string, sourceFile: SourceFile): boolean {
  const read = VALUES_READ.get(sourceFile) ?? valuesRead(sourceFile);
  VALUES_READ.set(sourceFile, read);
  return read.any || read.names.has(field);
}

const isSetByPattern = (n: Node): boolean =>
  isBinaryExpression(n) &&
  n.operatorToken.kind === SyntaxKind.EqualsToken &&
  isObjectLiteralExpression(bare(n.left));

function valuesRead(sourceFile: SourceFile): ValuesRead {
  const names = new Set<string>();
  let any = false;
  const isCalledOrSet = (n: Node): boolean => {
    let at = n;
    while (isParenthesizedExpression(at.parent)) at = at.parent;
    const to = at.parent;
    return (
      (isCallExpression(to) && to.expression === at) ||
      (isBinaryExpression(to) &&
        to.operatorToken.kind === SyntaxKind.EqualsToken &&
        to.left === at &&
        isExpressionStatement(to.parent))
    );
  };
  const visit = (n: Node): void => {
    if (isPropertyAccessExpression(n) && !isCalledOrSet(n)) names.add(n.name.text);
    if (isSpreadAssignment(n) || isSetByPattern(n)) any = true;
    if (isElementAccessExpression(n) && isStringLiteral(bare(n.argumentExpression))) any = true;
    if (isBindingElement(n)) {
      const key = n.propertyName ?? n.name;
      if (key !== undefined && isIdentifier(key)) names.add(key.text);
    }
    n.forEachChild(visit);
  };
  visit(sourceFile);
  return { names, any };
}

export function partsThatMayBe(
  place: NamedPlace,
  owner: Node | undefined,
  reader: Reader,
): readonly NamedPlace[] {
  const cls = place.orDeeper === true ? undefined : classOf(owner, reader);
  let type = typeOfRoot(place, reader);
  return [...place.steps, undefined].flatMap((step, i) => {
    const part = mayBe(type, cls, reader) ? [{ ...place, steps: place.steps.slice(i) }] : [];
    type = type === undefined ? undefined : typeBelow(type, step, reader);
    return part;
  });
}

function classOf(owner: Node | undefined, reader: Reader): Node | undefined {
  if (owner === undefined) return undefined;
  if (isClassElement(owner)) return inStaticMember(owner) ? undefined : owner.parent;
  const { name } = owner as { name?: Node };
  const type = name !== undefined && isIdentifier(name) ? reader.typeOf(name) : undefined;
  return ownerOfType(type, reader.sourceFile);
}

function typeOfRoot({ root, declared }: NamedPlace, reader: Reader): SourceType | undefined {
  if (declared === undefined) return undefined;
  if (root === 'this') {
    const cls = declared.parent;
    return cls !== undefined &&
      isClassDeclaration(cls) &&
      cls.name !== undefined &&
      !inStaticMember(declared)
      ? { kind: 'named', name: cls.name }
      : undefined;
  }
  const { name } = declared as { name?: Node };
  return name !== undefined && isIdentifier(name) ? reader.typeOf(name) : undefined;
}

function typeBelow(type: SourceType, step: Step, reader: Reader): SourceType | undefined {
  if (typeof step !== 'string') return elementType(type);
  const owner = ownerOfType(type, reader.sourceFile);
  const [member, another] = owner === undefined ? [] : memberOf(owner, step);
  if (member === undefined || another !== undefined || isMethodDeclaration(member))
    return undefined;
  const { type: written, initializer } = member as PropertyDeclaration;
  return written ?? (initializer === undefined ? undefined : reader.typeOf(initializer));
}

function mayBe(type: SourceType | undefined, cls: Node | undefined, reader: Reader): boolean {
  if (type === undefined || cls === undefined || !isClassLikeDeclaration(cls)) return true;
  if (elementType(type) !== undefined) return false;
  const owner = ownerOfType(type, reader.sourceFile);
  if (owner === undefined || !isClassDeclaration(owner)) return true;
  return [owner, ...extending(owner)].some((c) => hasLevel(c, cls));
}

function hasLevel(owner: Parameters<typeof lineOf>[0], cls: ClassLikeDeclaration): boolean {
  const { levels, isWhole } = lineOf(owner);
  return !isWhole || levels.some((level) => level === cls);
}
