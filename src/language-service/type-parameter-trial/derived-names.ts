import type { Node, TypeNode } from 'typescript/ast';
import {
  isFunctionDeclaration,
  isGetAccessorDeclaration,
  isIdentifier,
  isMethodDeclaration,
  isParameterDeclaration,
  isPropertyDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';

export function mentions(node: Node, names: ReadonlySet<string>): boolean {
  if (isIdentifier(node)) return names.has(node.text);
  return node.forEachChild((child) => mentions(child, names) || undefined) ?? false;
}

function addNamesIn(node: Node, names: Set<string>): void {
  if (isIdentifier(node)) names.add(node.text);
  node.forEachChild((child) => addNamesIn(child, names));
}

function isDerived(
  { type, initializer }: { readonly type?: TypeNode; readonly initializer?: Node },
  names: ReadonlySet<string>,
): boolean {
  if (type !== undefined && mentions(type, names)) return true;
  if (initializer !== undefined) return mentions(initializer, names);
  return type === undefined;
}

export function derivedNames(owner: Node, typeParameters: readonly string[]): ReadonlySet<string> {
  const names = new Set(typeParameters);
  const visit = (node: Node): void => {
    if (
      isVariableDeclaration(node) ||
      isParameterDeclaration(node) ||
      isPropertyDeclaration(node) ||
      isFunctionDeclaration(node) ||
      isMethodDeclaration(node) ||
      isGetAccessorDeclaration(node)
    ) {
      const { name } = node;
      if (name !== undefined && isDerived(node, names)) addNamesIn(name, names);
    }
    node.forEachChild(visit);
  };
  visit(owner);
  return names;
}
