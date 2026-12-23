import type { Expression, Node, NodeArray } from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isComputedPropertyName,
  isIdentifier,
  isMethodDeclaration,
  isNumericLiteral,
  isObjectLiteralExpression,
  isOmittedExpression,
  isPropertyAssignment,
  isShorthandPropertyAssignment,
  isSpreadAssignment,
  isSpreadElement,
  isStringLiteral,
} from 'typescript/ast/is';
import { evaluate } from './expressions.js';
import type { ExpressionContext } from './expressions.js';
import { propertyKeyOf } from './members.js';
import { isCompound, isRefused, needsRun } from './values.js';
import type { Value } from './values.js';

export function arrayOf(
  node: Node | { readonly elements: NodeArray<Expression> },
  context: ExpressionContext,
): Value {
  const elements =
    'elements' in node
      ? (node.elements as NodeArray<Expression>)
      : isArrayLiteralExpression(node)
        ? node.elements
        : [];
  const items: Value[] = [];
  for (const element of elements) {
    if (isOmittedExpression(element)) items.push(undefined);
    else if (isSpreadElement(element)) {
      const spread = evaluate(element.expression, context);
      if (isRefused(spread)) return spread;
      if (typeof spread === 'string') items.push(...spread);
      else if (isCompound(spread) && spread.of === 'array') {
        for (const item of spread.items) items.push(item);
      } else return needsRun('it spreads a value that is not an array');
    } else items.push(evaluate(element, context));
  }
  return { of: 'array', items };
}

export function objectOf(node: Node, context: ExpressionContext): Value {
  const fields = new Map<string, Value>();
  if (!isObjectLiteralExpression(node)) return { of: 'object', fields };
  for (const property of node.properties) {
    if (isSpreadAssignment(property)) {
      const spread = evaluate(property.expression, context);
      if (isRefused(spread)) return spread;
      if (isCompound(spread) && spread.of === 'object') {
        if (spread.open !== undefined) return needsRun(`it spreads "${spread.open.name}"`);
        for (const [key, value] of spread.fields) fields.set(key, value);
      } else if (isCompound(spread) && spread.of === 'array') {
        if (spread.items.includes(undefined)) {
          return needsRun('it spreads a list with a hole or an undefined element into an object');
        }
        spread.items.forEach((value, index) => fields.set(String(index), value));
      } else if (spread !== null && spread !== undefined) {
        return needsRun('it spreads a value that is not an object');
      }
      continue;
    }
    const name = property.name!;
    let key: string | undefined;
    if (isComputedPropertyName(name)) {
      const computed = evaluate(name.expression, context);
      if (isRefused(computed)) return computed;
      key = propertyKeyOf(computed);
    } else if (isIdentifier(name) || isStringLiteral(name) || isNumericLiteral(name)) {
      key = name.text;
    }
    if (key === undefined) return needsRun('it has a key that is not a string or a number');
    if (isPropertyAssignment(property)) {
      if (key === '__proto__' && !isComputedPropertyName(name)) {
        return needsRun('it sets the prototype of an object');
      }
      fields.set(key, evaluate(property.initializer, context));
    } else if (isShorthandPropertyAssignment(property) && isIdentifier(property.name)) {
      fields.set(key, context.read(property.name));
    } else if (isMethodDeclaration(property)) fields.set(key, { of: 'function' });
    else fields.set(key, needsRun(`it runs the getter or setter "${key}"`));
  }
  return { of: 'object', fields };
}
