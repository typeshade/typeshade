// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { functionValueSignature } from './registry.js';

function at<T extends ts.Node>(made: T, from: ts.Node, parent: ts.Node): T {
  ts.setTextRange(made, from);
  (made as { parent: ts.Node }).parent = parent;
  return made;
}

function repeated(
  x: ts.Expression,
  parent: ts.Node,
  scope: LoweringScope,
): ts.Expression | undefined {
  if (ts.isParenthesizedExpression(x)) return repeated(x.expression, parent, scope);
  if (ts.isIdentifier(x)) return at(ts.factory.createIdentifier(x.text), x, parent);
  if (x.kind === ts.SyntaxKind.ThisKeyword) return at(ts.factory.createThis(), x, parent);
  if (ts.isNumericLiteral(x)) return at(ts.factory.createNumericLiteral(x.text), x, parent);
  if (ts.isPropertyAccessExpression(x) && ts.isIdentifier(x.name)) {
    const made = at(
      ts.factory.createPropertyAccessExpression(ts.factory.createIdentifier('_'), x.name.text),
      x,
      parent,
    );
    at(made.name, x.name, made);
    const base = repeated(x.expression, made, scope);
    if (base === undefined) return undefined;
    (made as { expression: ts.Expression }).expression = base;
    return made;
  }
  if (ts.isElementAccessExpression(x)) {
    const made = at(
      ts.factory.createElementAccessExpression(
        ts.factory.createIdentifier('_'),
        ts.factory.createIdentifier('_'),
      ),
      x,
      parent,
    );
    const base = repeated(x.expression, made, scope);
    const index = repeated(x.argumentExpression, made, scope);
    if (base === undefined || index === undefined) return undefined;
    (made as { expression: ts.Expression }).expression = base;
    (made as { argumentExpression: ts.Expression }).argumentExpression = index;
    return made;
  }
  if (ts.isConditionalExpression(x)) {
    const made = at(
      ts.factory.createConditionalExpression(
        ts.factory.createIdentifier('_'),
        undefined,
        ts.factory.createIdentifier('_'),
        undefined,
        ts.factory.createIdentifier('_'),
      ),
      x,
      parent,
    );
    const condition = repeated(x.condition, made, scope);
    const whenTrue = repeated(x.whenTrue, made, scope);
    const whenFalse = repeated(x.whenFalse, made, scope);
    if (condition === undefined || whenTrue === undefined || whenFalse === undefined)
      return undefined;
    (made as { condition: ts.Expression }).condition = condition;
    (made as { whenTrue: ts.Expression }).whenTrue = whenTrue;
    (made as { whenFalse: ts.Expression }).whenFalse = whenFalse;
    return made;
  }
  if (ts.isBinaryExpression(x)) {
    const made = at(
      ts.factory.createBinaryExpression(
        ts.factory.createIdentifier('_'),
        ts.factory.createToken(x.operatorToken.kind as ts.BinaryOperator),
        ts.factory.createIdentifier('_'),
      ),
      x,
      parent,
    );
    at(made.operatorToken, x.operatorToken, made);
    const left = repeated(x.left, made, scope);
    const right = repeated(x.right, made, scope);
    if (left === undefined || right === undefined) return undefined;
    (made as { left: ts.Expression }).left = left;
    (made as { right: ts.Expression }).right = right;
    return made;
  }
  if (ts.isCallExpression(x) && ts.isIdentifier(x.expression)) {
    if (scope.resolveCallee(x.expression.text) === undefined) return undefined;
    const callee = ts.factory.createIdentifier(x.expression.text);
    const made = at(ts.factory.createCallExpression(callee, undefined, []), x, parent);
    at(callee, x.expression, made);
    const args = x.arguments.map((a) => repeated(a, made, scope));
    if (args.some((a) => a === undefined)) return undefined;
    (made as { arguments: ts.NodeArray<ts.Expression> }).arguments = ts.factory.createNodeArray(
      args as ts.Expression[],
    );
    return made;
  }
  return undefined;
}

export function arrowCalling(
  callback: ts.Expression,
  count: number,
  scope: LoweringScope,
): ts.ArrowFunction | undefined {
  const names = Array.from({ length: count }, (_, i) => `callback_arg_${String(i)}`);
  const arrow = at(
    ts.factory.createArrowFunction(
      undefined,
      undefined,
      names.map((n) => ts.factory.createParameterDeclaration(undefined, undefined, n)),
      undefined,
      ts.factory.createToken(ts.SyntaxKind.EqualsGreaterThanToken),
      ts.factory.createIdentifier('_'),
    ),
    callback,
    callback.parent,
  );
  for (const p of arrow.parameters) {
    at(p, callback, arrow);
    at(p.name, callback, p);
  }
  const call = at(
    ts.factory.createCallExpression(ts.factory.createIdentifier('_'), undefined, []),
    callback,
    arrow,
  );
  const callee = repeated(callback, call, scope);
  if (callee === undefined) return undefined;
  const args = names.map((n) => at(ts.factory.createIdentifier(n), callback, call));
  (call as { expression: ts.Expression }).expression = callee;
  (call as { arguments: ts.NodeArray<ts.Expression> }).arguments = ts.factory.createNodeArray(args);
  (arrow as { body: ts.ConciseBody }).body = call;
  return arrow;
}

export function heldCallback(
  callback: ts.Expression,
  most: number,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
): ts.ArrowFunction | undefined {
  if (ts.isIdentifier(callback) && scope.resolveCallee(callback.text) !== undefined)
    return undefined;
  const scratch: TsCompilerDiagnostic[] = [];
  const value = scope.lower.expression(callback, sourceFile, scope, scratch);
  const signature = functionValueSignature(value?.type);
  if (signature === undefined || signature.params.length > most) return undefined;
  return arrowCalling(callback, signature.params.length, scope);
}
