import ts from 'typescript';

export function at<T extends ts.Node>(made: T, from: ts.Node, parent: ts.Node): T {
  ts.setTextRange(made, from);
  (made as { parent: ts.Node }).parent = parent;
  return made;
}

export function unparenthesized(x: ts.Expression): ts.Expression {
  return ts.isParenthesizedExpression(x) ? unparenthesized(x.expression) : x;
}

export const isWritten = (x: ts.Expression): x is ts.ArrowFunction | ts.FunctionExpression =>
  ts.isArrowFunction(x) || ts.isFunctionExpression(x);

export const argumentNames = (count: number): string[] =>
  Array.from({ length: count }, (_, i) => `callback_arg_${String(i)}`);

export function madeArrow(callback: ts.Expression, names: readonly string[]): ts.ArrowFunction {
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
  return arrow;
}

export function setBody(arrow: ts.ArrowFunction, body: ts.Expression): ts.ArrowFunction {
  (arrow as { body: ts.ConciseBody }).body = body;
  return arrow;
}

export function callMade(
  target: (call: ts.CallExpression) => ts.Expression | undefined,
  names: readonly string[],
  from: ts.Node,
  parent: ts.Node,
): ts.CallExpression | undefined {
  const call = at(
    ts.factory.createCallExpression(ts.factory.createIdentifier('_'), undefined, []),
    from,
    parent,
  );
  const callee = target(call);
  if (callee === undefined) return undefined;
  (call as { expression: ts.Expression }).expression = callee;
  (call as { arguments: ts.NodeArray<ts.Expression> }).arguments = ts.factory.createNodeArray(
    names.map((n) => at(ts.factory.createIdentifier(n), from, call)),
  );
  return call;
}

export const named = (name: string, from: ts.Node, parent: ts.Node): ts.Identifier =>
  at(ts.factory.createIdentifier(name), from, parent);
