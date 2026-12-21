import { ts } from '../api/index.js';

function candidateOf(
  type: ts.TypeNode | undefined,
  candidates: readonly string[],
): string | undefined {
  if (type === undefined || !ts.isTypeReferenceNode(type) || !ts.isIdentifier(type.typeName))
    return undefined;
  const name = type.typeName.text;
  return candidates.includes(name) ? name : undefined;
}

function declaredName(
  sourceFile: ts.SourceFile,
  name: string,
  candidates: readonly string[],
): string | undefined {
  let found: string | undefined;
  const visit = (node: ts.Node): void => {
    if (found !== undefined) return;
    if (
      (ts.isParameter(node) || ts.isVariableDeclaration(node)) &&
      ts.isIdentifier(node.name) &&
      node.name.text === name
    )
      found = candidateOf(node.type, candidates);
    node.forEachChild(visit);
  };
  visit(sourceFile);
  return found;
}

export function namedByContext(
  literal: ts.TypeLiteralNode,
  candidates: readonly string[],
  sourceFile: ts.SourceFile,
): readonly string[] {
  const parent = literal.parent;
  if (
    (ts.isVariableDeclaration(parent) || ts.isParameter(parent)) &&
    parent.type === literal &&
    parent.initializer !== undefined &&
    ts.isIdentifier(parent.initializer)
  ) {
    const named = declaredName(sourceFile, parent.initializer.text, candidates);
    return named === undefined ? [] : [named];
  }
  return [];
}
