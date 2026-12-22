import type { Expression, Node, NodeArray, TypeParameterDeclaration } from 'typescript/ast';
import { isIdentifier, isParameterDeclaration } from 'typescript/ast/is';
import { declarationOf } from './declaration-of.js';
import { skipParenNodes } from './written-syntax.js';

const typeParameterNames = (node: Node): string[] => {
  const names: string[] = [];
  for (let n: Node | undefined = node.parent; n !== undefined; n = n.parent) {
    const own = n as { readonly typeParameters?: NodeArray<TypeParameterDeclaration> };
    names.push(...(own.typeParameters?.map((t) => t.name.text) ?? []));
  }
  return names;
};

export function readsGeneric(node: Expression): boolean {
  const n = skipParenNodes(node);
  if (!isIdentifier(n)) return false;
  const d = declarationOf(n.text, n);
  const type = d !== undefined && isParameterDeclaration(d) ? d.type?.getText() : undefined;
  return type !== undefined && typeParameterNames(d!).includes(type);
}
