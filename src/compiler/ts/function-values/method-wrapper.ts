// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type { ArrowFunction, Expression, Node, NodeArray } from 'typescript/ast';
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
import {
  createBinaryExpression,
  createCallExpression,
  createConditionalExpression,
  createElementAccessExpression,
  createIdentifier,
  createKeywordExpression,
  createNodeArray,
  createNumericLiteral,
  createPropertyAccessExpression,
} from 'typescript/ast/factory';
import type { LoweringScope } from '../context.js';
import { argumentNames, at, callMade, madeArrow, setBody } from './made-arrow.js';

function repeated(x: Expression, parent: Node, scope: LoweringScope): Expression | undefined {
  if (isParenthesizedExpression(x)) return repeated(x.expression, parent, scope);
  if (isIdentifier(x)) return at(createIdentifier(x.text), x, parent);
  if (x.kind === SyntaxKind.ThisKeyword)
    return at(createKeywordExpression(SyntaxKind.ThisKeyword), x, parent);
  if (isNumericLiteral(x)) return at(createNumericLiteral(x.text), x, parent);
  if (x.kind === SyntaxKind.TrueKeyword)
    return at(createKeywordExpression(SyntaxKind.TrueKeyword), x, parent);
  if (x.kind === SyntaxKind.FalseKeyword)
    return at(createKeywordExpression(SyntaxKind.FalseKeyword), x, parent);
  if (isPropertyAccessExpression(x) && isIdentifier(x.name)) {
    const made = at(createPropertyAccessExpression(createIdentifier('_'), x.name.text), x, parent);
    at(made.name, x.name, made);
    const base = repeated(x.expression, made, scope);
    if (base === undefined) return undefined;
    (made as { expression: Expression }).expression = base;
    return made;
  }
  if (isElementAccessExpression(x)) {
    const made = at(
      createElementAccessExpression(createIdentifier('_'), createIdentifier('_')),
      x,
      parent,
    );
    const base = repeated(x.expression, made, scope);
    const index = repeated(x.argumentExpression, made, scope);
    if (base === undefined || index === undefined) return undefined;
    (made as { expression: Expression }).expression = base;
    (made as { argumentExpression: Expression }).argumentExpression = index;
    return made;
  }
  if (isConditionalExpression(x)) {
    const made = at(
      createConditionalExpression(
        createIdentifier('_'),
        undefined,
        createIdentifier('_'),
        undefined,
        createIdentifier('_'),
      ),
      x,
      parent,
    );
    const condition = repeated(x.condition, made, scope);
    const whenTrue = repeated(x.whenTrue, made, scope);
    const whenFalse = repeated(x.whenFalse, made, scope);
    if (condition === undefined || whenTrue === undefined || whenFalse === undefined)
      return undefined;
    (made as { condition: Expression }).condition = condition;
    (made as { whenTrue: Expression }).whenTrue = whenTrue;
    (made as { whenFalse: Expression }).whenFalse = whenFalse;
    return made;
  }
  if (isBinaryExpression(x)) {
    const made = at(
      createBinaryExpression(createIdentifier('_'), x.operatorToken.kind, createIdentifier('_')),
      x,
      parent,
    );
    at(made.operatorToken, x.operatorToken, made);
    const left = repeated(x.left, made, scope);
    const right = repeated(x.right, made, scope);
    if (left === undefined || right === undefined) return undefined;
    (made as { left: Expression }).left = left;
    (made as { right: Expression }).right = right;
    return made;
  }
  if (isCallExpression(x) && isIdentifier(x.expression)) {
    if (scope.resolveCallee(x.expression.text) === undefined) return undefined;
    const callee = createIdentifier(x.expression.text);
    const made = at(createCallExpression(callee, undefined, []), x, parent);
    at(callee, x.expression, made);
    const args = x.arguments.map((a) => repeated(a, made, scope));
    if (args.some((a) => a === undefined)) return undefined;
    (made as { arguments: NodeArray<Expression> }).arguments = createNodeArray(
      args as Expression[],
    );
    return made;
  }
  return undefined;
}

export function arrowCalling(
  callback: Expression,
  count: number,
  scope: LoweringScope,
  passes: number = count,
): ArrowFunction | undefined {
  const names = argumentNames(count);
  const arrow = madeArrow(callback, names);
  const call = callMade(
    (made) => repeated(callback, made, scope),
    names.slice(0, passes),
    callback,
    arrow,
  );
  return call === undefined ? undefined : setBody(arrow, call);
}
