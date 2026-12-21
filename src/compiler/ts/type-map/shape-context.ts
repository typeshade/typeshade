import type { Node, SourceFile, TypeLiteralNode, TypeNode } from 'typescript/ast';
import {
  isIdentifier,
  isParameterDeclaration,
  isTypeReferenceNode,
  isVariableDeclaration,
} from 'typescript/ast/is';

function candidateOf(
  type: TypeNode | undefined,
  candidates: readonly string[],
): string | undefined {
  if (type === undefined || !isTypeReferenceNode(type) || !isIdentifier(type.typeName))
    return undefined;
  const name = type.typeName.text;
  return candidates.includes(name) ? name : undefined;
}

function declaredName(
  sourceFile: SourceFile,
  name: string,
  candidates: readonly string[],
): string | undefined {
  let found: string | undefined;
  const visit = (node: Node): void => {
    if (found !== undefined) return;
    if (
      (isParameterDeclaration(node) || isVariableDeclaration(node)) &&
      isIdentifier(node.name) &&
      node.name.text === name
    )
      found = candidateOf(node.type, candidates);
    node.forEachChild(visit);
  };
  visit(sourceFile);
  return found;
}

export function namedByContext(
  literal: TypeLiteralNode,
  candidates: readonly string[],
  sourceFile: SourceFile,
): readonly string[] {
  const parent = literal.parent;
  if (
    (isVariableDeclaration(parent) || isParameterDeclaration(parent)) &&
    parent.type === literal &&
    parent.initializer !== undefined &&
    isIdentifier(parent.initializer)
  ) {
    const named = declaredName(sourceFile, parent.initializer.text, candidates);
    return named === undefined ? [] : [named];
  }
  return [];
}
