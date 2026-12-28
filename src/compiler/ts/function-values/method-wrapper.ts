// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { Origin } from './identity/origin.js';
import { SyntaxKind } from 'typescript/ast';
import type { Expression, PropertyAccessExpression } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isIdentifier,
  isNumericLiteral,
  isParenthesizedExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import type { LoweringScope } from '../context.js';
import { lowerMethodCallOf } from '../lower/class-methods/call-of-parts.js';
import { argumentNames, type MadeFunction } from './made-function.js';

function readAgain(x: Expression, scope: LoweringScope): boolean {
  if (isParenthesizedExpression(x)) return readAgain(x.expression, scope);
  if (isIdentifier(x) || isNumericLiteral(x)) return true;
  if (
    x.kind === SyntaxKind.ThisKeyword ||
    x.kind === SyntaxKind.TrueKeyword ||
    x.kind === SyntaxKind.FalseKeyword
  ) {
    return true;
  }
  if (isPropertyAccessExpression(x)) return isIdentifier(x.name) && readAgain(x.expression, scope);
  if (isElementAccessExpression(x)) {
    return readAgain(x.expression, scope) && readAgain(x.argumentExpression, scope);
  }
  if (isConditionalExpression(x)) {
    return [x.condition, x.whenTrue, x.whenFalse].every((part) => readAgain(part, scope));
  }
  if (isBinaryExpression(x)) return readAgain(x.left, scope) && readAgain(x.right, scope);
  if (isCallExpression(x) && isIdentifier(x.expression)) {
    return (
      scope.resolveCallee(x.expression.text) !== undefined &&
      x.arguments.every((a) => readAgain(a, scope))
    );
  }
  return false;
}

export function methodCalling(
  method: PropertyAccessExpression,
  count: number,
  scope: LoweringScope,
  passes: number = count,
  stands?: Origin,
): MadeFunction | undefined {
  if (!readAgain(method, scope)) return undefined;
  const names = argumentNames(count);
  return {
    kind: 'made-function',
    site: method,
    parameters: names,
    reads: [method],
    stands: () => stands ?? { kind: 'method', name: method.name.text },
    value: (body) =>
      lowerMethodCallOf(
        method,
        method,
        undefined,
        names.slice(0, passes).map(body.param),
        body.sourceFile,
        body.scope,
        body.diagnostics,
      ),
  };
}
