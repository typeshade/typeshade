// Implements: Rule 8.8 (docs/language-design.md; traced in reqs/).
import type {
  BindingElement,
  Expression,
  GetAccessorDeclaration,
  Node,
  ObjectBindingPattern,
  PropertyDeclaration,
} from 'typescript/ast';
import {
  isBindingElement,
  isClassDeclaration,
  isConditionalExpression,
  isGetAccessorDeclaration,
  isIdentifier,
  isObjectBindingPattern,
  isObjectLiteralExpression,
  isParameterDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { extending, lineOf, memberOf, nearest } from '../object-reference/class-lines.js';
import { ownerOfType } from '../object-reference/members.js';
import { bare } from '../object-reference/places.js';
import type { Reader } from '../source-types.js';
import type { SourceType } from '../source-types/element-type.js';

const isRunning = (n: Node): n is GetAccessorDeclaration =>
  isGetAccessorDeclaration(n) && n.body !== undefined;

function gettersOfType(
  type: SourceType | undefined,
  name: string,
  reader: Reader,
): readonly GetAccessorDeclaration[] {
  const owner = ownerOfType(type, reader.sourceFile);
  if (owner === undefined || !isClassDeclaration(owner)) return [];
  const found = [owner, ...extending(owner)].flatMap((c) =>
    nearest(lineOf(c).levels, name, false, () => true),
  );
  return [...new Set(found)].filter(isRunning);
}

function gettersOfValue(
  value: Expression,
  name: string,
  reader: Reader,
): readonly GetAccessorDeclaration[] {
  const e = bare(value);
  if (isConditionalExpression(e))
    return [e.whenTrue, e.whenFalse].flatMap((arm) => gettersOfValue(arm, name, reader));
  if (isObjectLiteralExpression(e))
    return [...e.properties].filter(isRunning).filter((m) => keyOf(m.name) === name);
  const type = reader.typeOf(e);
  if (type !== undefined || !isIdentifier(e)) return gettersOfType(type, name, reader);
  const declared = reader.declOf(e.text, e);
  return declared !== undefined && isVariableDeclaration(declared) && declared.initializer
    ? gettersOfValue(declared.initializer, name, reader)
    : [];
}

const keyOf = (name: Node | undefined): string | undefined =>
  name !== undefined && isIdentifier(name) ? name.text : undefined;

const keyRead = (element: BindingElement): string | undefined =>
  keyOf(element.propertyName ?? element.name);

function typeOfPattern(pattern: ObjectBindingPattern, reader: Reader): SourceType | undefined {
  const holder = pattern.parent;
  if (isVariableDeclaration(holder) || isParameterDeclaration(holder))
    return holder.type ?? (holder.initializer && reader.typeOf(holder.initializer));
  if (!isBindingElement(holder) || !isObjectBindingPattern(holder.parent)) return undefined;
  const key = keyRead(holder);
  if (key === undefined) return undefined;
  const owner = ownerOfType(typeOfPattern(holder.parent, reader), reader.sourceFile);
  const [field] = owner === undefined ? [] : memberOf(owner, key);
  if (field === undefined || isGetAccessorDeclaration(field))
    return field === undefined ? undefined : (field as GetAccessorDeclaration).type;
  const { type, initializer } = field as PropertyDeclaration;
  return type ?? (initializer && reader.typeOf(initializer));
}

export function gettersDestructured(
  element: BindingElement,
  reader: Reader,
): readonly GetAccessorDeclaration[] {
  const pattern = element.parent;
  const name = keyRead(element);
  if (name === undefined || !isObjectBindingPattern(pattern)) return [];
  const { parent } = pattern;
  const value = isVariableDeclaration(parent) && !parent.type ? parent.initializer : undefined;
  return value === undefined
    ? gettersOfType(typeOfPattern(pattern, reader), name, reader)
    : gettersOfValue(value, name, reader);
}
