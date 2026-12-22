import ts from 'typescript';
import { checkerOf } from './checker.js';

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

export function declarationKey(node: ts.Node | undefined): ts.Node | undefined {
  if (node === undefined) return undefined;
  if (ts.isClassDeclaration(node))
    return node.members.find((m) => ts.isConstructorDeclaration(m) && m.body !== undefined) ?? node;
  if (
    (ts.isVariableDeclaration(node) || ts.isPropertyDeclaration(node)) &&
    node.initializer !== undefined &&
    (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))
  )
    return node.initializer;
  return node;
}

function referencesIn(fn: Declared, checker: ts.TypeChecker): Set<ts.Node> {
  const references = new Set<ts.Node>();
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node)) {
      const symbol =
        ts.isShorthandPropertyAssignment(node.parent) && node.parent.name === node
          ? checker.getShorthandAssignmentValueSymbol(node.parent)
          : checker.getSymbolAtLocation(node);
      for (const declaration of symbol?.declarations ?? [])
        references.add(declarationKey(declaration)!);
    } else if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isIdentifier(node.left)
    )
      visit(node.right);
    else ts.forEachChild(node, visit);
  };
  if (fn.body !== undefined) visit(fn.body);
  return references;
}

export function referencesOfUnlowered(
  sourceFile: ts.SourceFile,
  statements: readonly ts.Statement[],
  lowered: ReadonlySet<ts.Node | undefined>,
): readonly ReadonlySet<ts.Node>[] {
  const unlowered = statements.flatMap(functionsOf).filter((fn) => !lowered.has(fn));
  if (unlowered.length === 0) return [];
  const checker = checkerOf(sourceFile);
  const pending = unlowered.map((fn) => ({ fn, references: referencesIn(fn, checker) }));
  return pending.map(({ references }) => {
    const all = new Set(references);
    for (const reference of all)
      for (const other of pending)
        if (other.fn === reference) for (const n of other.references) all.add(n);
    return all;
  });
}
