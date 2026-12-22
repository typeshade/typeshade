import ts from 'typescript';
import { declarationOf } from './declaration-of.js';
import { skipParenNodes } from './written-syntax.js';

const typeParameterNames = (node: ts.Node): string[] => {
  const names: string[] = [];
  for (let n: ts.Node | undefined = node.parent; n !== undefined; n = n.parent) {
    const own = n as { readonly typeParameters?: ts.NodeArray<ts.TypeParameterDeclaration> };
    names.push(...(own.typeParameters?.map((t) => t.name.text) ?? []));
  }
  return names;
};

export function readsGeneric(node: ts.Expression): boolean {
  const n = skipParenNodes(node);
  if (!ts.isIdentifier(n)) return false;
  const d = declarationOf(n.text, n);
  const type = d !== undefined && ts.isParameter(d) ? d.type?.getText() : undefined;
  return type !== undefined && typeParameterNames(d!).includes(type);
}
