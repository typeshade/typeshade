import type { BindingName, BindingPattern, Expression, TypeNode } from 'typescript/ast';
import {
  isArrayBindingPattern,
  isArrayLiteralExpression,
  isArrowFunction,
  isFunctionExpression,
  isIdentifier,
  isNonNullExpression,
  isObjectBindingPattern,
  isObjectLiteralExpression,
  isOmittedExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isSatisfiesExpression,
  isSpreadElement,
  isStringLiteral,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import { isShorthandProperty } from '../syntax/shorthand-property.js';
import { isAssertion } from '../syntax/wrapper.js';

const isConstTypeReference = (type: TypeNode): boolean =>
  isTypeReferenceNode(type) && isIdentifier(type.typeName) && type.typeName.text === 'const';

export interface WrittenPart {
  readonly key: string;
  readonly value: Expression;
}

export interface Taker {
  readonly key: string;
  readonly name: BindingName;
}

export function writtenParts(source: Expression): readonly WrittenPart[] | undefined {
  const parts: WrittenPart[] = [];
  if (isArrayLiteralExpression(source)) {
    for (const [index, value] of source.elements.entries()) {
      if (isSpreadElement(value) || isOmittedExpression(value)) return undefined;
      parts.push({ key: String(index), value });
    }
    return parts;
  }
  if (!isObjectLiteralExpression(source)) return undefined;
  for (const property of source.properties) {
    if (isShorthandProperty(property) && property.objectAssignmentInitializer === undefined) {
      parts.push({ key: property.name.text, value: property.name });
    } else if (
      isPropertyAssignment(property) &&
      (isIdentifier(property.name) || isStringLiteral(property.name))
    ) {
      parts.push({ key: property.name.text, value: property.initializer });
    } else return undefined;
  }
  return new Set(parts.map((p) => p.key)).size === parts.length ? parts : undefined;
}

const isFunctionOrName = (value: Expression): boolean =>
  isIdentifier(value) ||
  isPropertyAccessExpression(value) ||
  isArrowFunction(value) ||
  isFunctionExpression(value);

export function computedParts(value: Expression): readonly Expression[] {
  const source = writtenSource(value);
  const parts = writtenParts(source);
  if (parts !== undefined) return parts.flatMap((p) => computedParts(p.value));
  return isFunctionOrName(source) ? [] : [source];
}

export function writtenSource(source: Expression): Expression {
  let at = source;
  while (
    isParenthesizedExpression(at) ||
    isSatisfiesExpression(at) ||
    isNonNullExpression(at) ||
    (isAssertion(at) && isConstTypeReference(at.type))
  )
    at = at.expression;
  return at;
}

export function partsOf(
  patterns: readonly BindingPattern[],
  value: Expression,
): readonly WrittenPart[] | undefined {
  const source = writtenSource(value);
  const isWrittenFor = isArrayLiteralExpression(source)
    ? isArrayBindingPattern
    : isObjectBindingPattern;
  return patterns.every(isWrittenFor) ? writtenParts(source) : undefined;
}

export function takersOf(pattern: BindingPattern): readonly Taker[] {
  const inArray = isArrayBindingPattern(pattern);
  return [...pattern.elements].flatMap((element, index) => {
    if (element.name === undefined) return [];
    const key = element.propertyName ?? element.name;
    if (inArray) return [{ key: String(index), name: element.name }];
    return isIdentifier(key) ? [{ key: key.text, name: element.name }] : [];
  });
}
