// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type {
  ArrowFunction,
  ConciseBody,
  Expression,
  FunctionExpression,
  Node,
  NodeArray,
  SourceFile,
} from 'typescript/ast';
import {
  isArrowFunction,
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isFunctionExpression,
  isIdentifier,
  isNumericLiteral,
  isParenthesizedExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import {
  createArrowFunction,
  createBinaryExpression,
  createCallExpression,
  createConditionalExpression,
  createElementAccessExpression,
  createIdentifier,
  createKeywordExpression,
  createNodeArray,
  createNumericLiteral,
  createParameterDeclaration,
  createParenthesizedExpression,
  createPropertyAccessExpression,
  createToken,
} from 'typescript/ast/factory';
import { withSourceRange } from '../synthesized-range.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { functionValueSignature } from './registry.js';

function at<T extends Node>(made: T, from: Node, parent: Node): T {
  withSourceRange(made, from);
  (made as { parent: Node }).parent = parent;
  return made;
}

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

function unparenthesized(x: Expression): Expression {
  return isParenthesizedExpression(x) ? unparenthesized(x.expression) : x;
}

const isWritten = (x: Expression): x is ArrowFunction | FunctionExpression =>
  isArrowFunction(x) || isFunctionExpression(x);

function choosesAWrittenFunction(callback: Expression): boolean {
  const x = unparenthesized(callback);
  return (
    isConditionalExpression(x) &&
    [x.whenTrue, x.whenFalse].some((arm) => {
      const a = unparenthesized(arm);
      return isWritten(a) || choosesAWrittenFunction(a);
    })
  );
}

function arityOf(
  arm: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): number | undefined {
  const x = unparenthesized(arm);
  if (isWritten(x)) return x.parameters.length;
  if (isConditionalExpression(x)) {
    const arities = [x.whenTrue, x.whenFalse].map((a) => arityOf(a, sourceFile, scope));
    return arities.includes(undefined) ? undefined : Math.max(...(arities as number[]));
  }
  if (isIdentifier(x)) {
    const named = scope.resolveCallee(x.text);
    if (named !== undefined) return named.params.length - scope.capturesOf(named.name).length;
  }
  const value = scope.lower.expression(x, sourceFile, scope, []);
  return functionValueSignature(value?.type)?.params.length;
}

function callOf(
  callee: Expression,
  names: readonly string[],
  parent: Node,
  sourceFile: SourceFile,
  scope: LoweringScope,
): Expression | undefined {
  const x = unparenthesized(callee);
  if (isConditionalExpression(x) && choosesAWrittenFunction(x)) {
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
    const whenTrue = callOf(x.whenTrue, names, made, sourceFile, scope);
    const whenFalse = callOf(x.whenFalse, names, made, sourceFile, scope);
    if (condition === undefined || whenTrue === undefined || whenFalse === undefined)
      return undefined;
    (made as { condition: Expression }).condition = condition;
    (made as { whenTrue: Expression }).whenTrue = whenTrue;
    (made as { whenFalse: Expression }).whenFalse = whenFalse;
    return made;
  }
  const call = at(createCallExpression(createIdentifier('_'), undefined, []), callee, parent);
  const target = isWritten(x)
    ? at(createParenthesizedExpression(x), x, call)
    : repeated(x, call, scope);
  if (target === undefined) return undefined;
  const own = arityOf(x, sourceFile, scope) ?? names.length;
  (call as { expression: Expression }).expression = target;
  (call as { arguments: NodeArray<Expression> }).arguments = createNodeArray(
    names.slice(0, own).map((n) => at(createIdentifier(n), callee, call)),
  );
  return call;
}

export function arrowCalling(
  callback: Expression,
  count: number,
  scope: LoweringScope,
  sourceFile?: SourceFile,
  passes: number = count,
): ArrowFunction | undefined {
  const names = Array.from({ length: count }, (_, i) => `callback_arg_${String(i)}`);
  const arrow = at(
    createArrowFunction(
      undefined,
      undefined,
      names.map((n) => createParameterDeclaration(undefined, undefined, n)),
      undefined,
      createToken(SyntaxKind.EqualsGreaterThanToken),
      createIdentifier('_'),
    ),
    callback,
    callback.parent,
  );
  for (const p of arrow.parameters) {
    at(p, callback, arrow);
    at(p.name, callback, p);
  }
  if (sourceFile !== undefined && choosesAWrittenFunction(callback)) {
    const body = callOf(callback, names, arrow, sourceFile, scope);
    if (body === undefined) return undefined;
    (arrow as { body: ConciseBody }).body = body;
    return arrow;
  }
  const call = at(createCallExpression(createIdentifier('_'), undefined, []), callback, arrow);
  const callee = repeated(callback, call, scope);
  if (callee === undefined) return undefined;
  const args = names.slice(0, passes).map((n) => at(createIdentifier(n), callback, call));
  (call as { expression: Expression }).expression = callee;
  (call as { arguments: NodeArray<Expression> }).arguments = createNodeArray(args);
  (arrow as { body: ConciseBody }).body = call;
  return arrow;
}

export function heldCallback(
  callback: Expression,
  most: number,
  sourceFile: SourceFile,
  scope: LoweringScope,
): ArrowFunction | undefined {
  if (isIdentifier(callback) && scope.resolveCallee(callback.text) !== undefined) return undefined;
  if (choosesAWrittenFunction(callback)) {
    const count = arityOf(callback, sourceFile, scope);
    return count === undefined || count > most
      ? undefined
      : arrowCalling(callback, count, scope, sourceFile);
  }
  const scratch: TsCompilerDiagnostic[] = [];
  const value = scope.lower.expression(callback, sourceFile, scope, scratch);
  const signature = functionValueSignature(value?.type);
  if (signature === undefined || signature.params.length > most) return undefined;
  return arrowCalling(callback, signature.params.length, scope);
}
