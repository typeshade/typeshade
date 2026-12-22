// Implements: Rule 8.8, Rule 8.25 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import { CALLBACK_METHODS } from './callback-methods.js';
import { functionsGivenBy } from './callees.js';
import { bare } from './places.js';
import { takesThePlace } from './written.js';

export function callbackWritesArray(call: ts.CallExpression, sourceFile: ts.SourceFile): boolean {
  if (!ts.isPropertyAccessExpression(call.expression)) return false;
  const method = call.expression.name.text;
  const callback = call.arguments[0] === undefined ? undefined : bare(call.arguments[0]);
  if (!CALLBACK_METHODS.has(method) || callback === undefined) return false;
  const element = method === 'reduce' ? 1 : 0;
  return functionsGivenBy(callback).some((written) =>
    [element, element + 2].some((i) => {
      const q = written.parameters[i];
      return q !== undefined && takesThePlace(q, sourceFile);
    }),
  );
}
