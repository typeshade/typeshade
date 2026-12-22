import ts from 'typescript';
import { calledBy } from './author-name.js';

type Declared = ts.FunctionLikeDeclaration;

function functionsOf(statement: ts.Statement): readonly Declared[] {
  const held = (e: ts.Expression | undefined): Declared[] =>
    e !== undefined && (ts.isArrowFunction(e) || ts.isFunctionExpression(e)) ? [e] : [];
  if (ts.isFunctionDeclaration(statement)) return [statement];
  if (ts.isVariableStatement(statement))
    return statement.declarationList.declarations.flatMap((d) => held(d.initializer));
  if (!ts.isClassDeclaration(statement)) return [];
  return statement.members.flatMap((m) =>
    ts.isPropertyDeclaration(m)
      ? held(m.initializer)
      : ts.isMethodDeclaration(m) || ts.isConstructorDeclaration(m) || ts.isAccessor(m)
        ? [m]
        : [],
  );
}

function namesIn(fn: Declared): Set<string> {
  const names = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node)) names.add(node.text);
    else if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isIdentifier(node.left)
    )
      visit(node.right);
    else ts.forEachChild(node, visit);
  };
  if (fn.body !== undefined) visit(fn.body);
  return names;
}

export function namesOfUnlowered(
  statements: readonly ts.Statement[],
  lowered: ReadonlySet<ts.Node | undefined>,
): readonly ReadonlySet<string>[] {
  const pending = statements
    .flatMap(functionsOf)
    .filter((fn) => !lowered.has(fn))
    .map((fn) => ({ called: calledBy(fn), names: namesIn(fn) }));
  return pending.map(({ names }) => {
    const all = new Set(names);
    for (const name of all)
      for (const other of pending)
        if (other.called === name) for (const n of other.names) all.add(n);
    return all;
  });
}
