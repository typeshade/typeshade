// Implements: Rule 8.8 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type {
  BindingElement,
  Expression,
  Identifier,
  Node,
  ObjectBindingPattern,
  PropertyDeclaration,
} from 'typescript/ast';
import {
  isBinaryExpression,
  isBindingElement,
  isCallExpression,
  isConditionalExpression,
  isGetAccessorDeclaration,
  isIdentifier,
  isImportDeclaration,
  isObjectBindingPattern,
  isObjectLiteralExpression,
  isParameterDeclaration,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isTypeLiteralNode,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { SWIZZLE_NAME } from '../../../core/ir/lanes.js';
import { lineOf, memberOf, nearest } from '../object-reference/class-lines.js';
import { gettersNamed, type Running } from '../object-reference/members.js';
import { CHOICES } from '../object-reference/origins.js';
import { bare } from '../object-reference/places.js';
import { functionsGivenBy } from '../object-reference/callees.js';
import { nodeRunTable } from '../source-file/run-state.js';
import type { Reader } from '../source-types.js';
import {
  eitherShape,
  shapeOf,
  UNKNOWN,
  VECTOR,
  VECTOR_TYPE,
  type TypeShape,
} from './type-shape.js';

interface Value {
  readonly literals: readonly Node[];
  readonly shape: TypeShape;
}

const typed = (shape: TypeShape): Value => ({ literals: [], shape });

const either = (values: readonly Value[]): Value => ({
  literals: [...new Set(values.flatMap((v) => v.literals))],
  shape: eitherShape(values.map((v) => v.shape)),
});

const isRunning = (n: Node): n is Running => isGetAccessorDeclaration(n) && n.body !== undefined;

const nameOf = (member: Node): Node | undefined => (member as { name?: Node }).name;

const keyOf = (name: Node | undefined): string | undefined =>
  name !== undefined && isIdentifier(name) ? name.text : undefined;

const keyRead = (element: BindingElement): string | undefined =>
  keyOf(element.propertyName ?? element.name);

const isArithmetic = (kind: SyntaxKind): boolean =>
  !CHOICES.has(kind) && kind !== SyntaxKind.CommaToken && kind !== SyntaxKind.EqualsToken;

function valueOf(value: Expression, reader: Reader): Value {
  const e = bare(value);
  const of = (x: Expression): Value => valueOf(x, reader);
  if (isConditionalExpression(e)) return either([of(e.whenTrue), of(e.whenFalse)]);
  if (isPrefixUnaryExpression(e)) return NOTHING;
  if (isBinaryExpression(e)) {
    if (CHOICES.has(e.operatorToken.kind)) return either([of(e.left), of(e.right)]);
    return isArithmetic(e.operatorToken.kind) ? NOTHING : typed(UNKNOWN);
  }
  if (isObjectLiteralExpression(e)) return { literals: [e], shape: KNOWN };
  const type = reader.typeOf(e);
  if (type !== undefined) return typed(shapeOf(type));
  if (isCallExpression(e)) return valueOfCall(bare(e.expression), reader);
  if (isPropertyAccessExpression(e) && SWIZZLE_NAME.test(e.name.text))
    return typed(of(e.expression).shape.isVector === true ? VECTOR : UNKNOWN);
  if (!isIdentifier(e)) return typed(UNKNOWN);
  const declared = reader.declOf(e.text, e);
  if (declared === undefined) return typed(UNKNOWN);
  return once(declared, () =>
    isBindingElement(declared)
      ? valueOfElement(declared, reader)
      : isVariableDeclaration(declared) && declared.initializer !== undefined
        ? of(declared.initializer)
        : typed(UNKNOWN),
  );
}

const VALUES = nodeRunTable<Node, Value>();

function once(at: Node, read: () => Value): Value {
  const known = VALUES.get(at);
  if (known !== undefined) return known;
  VALUES.set(at, typed(UNKNOWN));
  const value = read();
  VALUES.set(at, value);
  return value;
}

const KNOWN: TypeShape = { classes: [], fieldsOf: [], isKnown: true };
const NOTHING: Value = typed(KNOWN);

function valueOfCall(callee: Expression, reader: Reader): Value {
  if (!isIdentifier(callee) || !isOfTheLanguage(callee, reader)) return typed(UNKNOWN);
  return VECTOR_TYPE.test(callee.text) ? typed(VECTOR) : NOTHING;
}

function isOfTheLanguage(e: Identifier, reader: Reader): boolean {
  return (
    reader.declOf(e.text, e) === undefined &&
    functionsGivenBy(e).length === 0 &&
    !reader.sourceFile.statements.some(isImportDeclaration)
  );
}

function valueOfElement(element: BindingElement, reader: Reader): Value {
  const key = keyRead(element);
  if (key === undefined || !isObjectBindingPattern(element.parent)) return typed(UNKNOWN);
  const { literals, shape } = valueOfPattern(element.parent, reader);
  if (literals.length > 0 || !shape.isKnown) return typed(UNKNOWN);
  return either(
    shape.fieldsOf.map((owner) => {
      const field = isTypeLiteralNode(owner)
        ? [...owner.members].find((m) => keyOf(nameOf(m)) === key)
        : memberOf(owner, key)[0];
      if (field === undefined) return typed(UNKNOWN);
      const { type, initializer } = field as PropertyDeclaration;
      if (type !== undefined) return typed(shapeOf(type));
      return initializer === undefined
        ? typed(UNKNOWN)
        : once(field, () => valueOf(initializer, reader));
    }),
  );
}

function valueOfPattern(pattern: ObjectBindingPattern, reader: Reader): Value {
  const holder = pattern.parent;
  if (isBindingElement(holder)) return valueOfElement(holder, reader);
  if (!isVariableDeclaration(holder) && !isParameterDeclaration(holder)) return typed(UNKNOWN);
  if (holder.type !== undefined) return typed(shapeOf(holder.type));
  return isVariableDeclaration(holder) && holder.initializer !== undefined
    ? valueOf(holder.initializer, reader)
    : typed(UNKNOWN);
}

export function gettersDestructured(element: BindingElement, reader: Reader): readonly Running[] {
  const name = keyRead(element);
  if (name === undefined || !isObjectBindingPattern(element.parent)) return [];
  const { literals, shape } = valueOfPattern(element.parent, reader);
  if (!shape.isKnown) return gettersNamed(name, reader.sourceFile);
  const written = literals.flatMap((l) =>
    isObjectLiteralExpression(l) ? [...l.properties].filter((m) => keyOf(nameOf(m)) === name) : [],
  );
  const held = shape.classes.flatMap((c) => nearest(lineOf(c).levels, name, false, () => true));
  return [...new Set([...written, ...held])].filter(isRunning);
}
