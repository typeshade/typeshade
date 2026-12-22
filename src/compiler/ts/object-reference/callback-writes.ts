// Implements: Rule 8.8, Rule 8.25 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import { functionAt } from './functions.js';
import { bare } from './places.js';
import { takesThePlace } from './written.js';

const ELEMENT_METHODS = new Set([
  'map',
  'forEach',
  'some',
  'every',
  'findIndex',
  'findLastIndex',
  'reduce',
]);

export function callbackWritesArray(call: ts.CallExpression, sourceFile: ts.SourceFile): boolean {
  if (!ts.isPropertyAccessExpression(call.expression)) return false;
  const method = call.expression.name.text;
  const callback = call.arguments[0] === undefined ? undefined : bare(call.arguments[0]);
  if (!ELEMENT_METHODS.has(method) || callback === undefined || !ts.isIdentifier(callback))
    return false;
  const written = functionAt(callback);
  const element = method === 'reduce' ? 1 : 0;
  return [element, element + 2].some((i) => {
    const q = written?.parameters[i];
    return q !== undefined && takesThePlace(q, sourceFile);
  });
}
