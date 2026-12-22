import ts from 'typescript';

export interface DeclaredFunction {
  readonly node: ts.FunctionDeclaration;
  readonly irName: string | undefined;
}

const isAmbient = (node: ts.FunctionDeclaration): boolean =>
  node.modifiers?.some((m) => m.kind === ts.SyntaxKind.DeclareKeyword) ?? false;

export function overloadSignatures(
  decls: readonly DeclaredFunction[],
): ReadonlySet<ts.FunctionDeclaration> {
  const named = decls.flatMap(({ node, irName }) =>
    node.name === undefined ? [] : [{ node, name: irName ?? node.name.text }],
  );
  const implemented = new Set(named.filter((d) => d.node.body).map((d) => d.name));
  return new Set(
    named
      .filter(({ node, name }) => !node.body && !isAmbient(node) && implemented.has(name))
      .map((d) => d.node),
  );
}
