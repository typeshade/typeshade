import { SyntaxKind } from 'typescript/ast';
import type { Node, TypeNode } from 'typescript/ast';
import {
  isIdentifier,
  isParenthesizedTypeNode,
  isTypeReferenceNode,
  isUnionTypeNode,
} from 'typescript/ast/is';
import { typeAliasNamed } from '../lower/function-types.js';

export function isUnionType(type: TypeNode): boolean {
  const seen = new Set<Node>();
  let t = type;
  while (!seen.has(t)) {
    seen.add(t);
    if (isParenthesizedTypeNode(t)) {
      t = t.type;
    } else if (isUnionTypeNode(t)) {
      return t.types.filter((m) => m.kind !== SyntaxKind.UndefinedKeyword).length > 1;
    } else if (isTypeReferenceNode(t) && isIdentifier(t.typeName)) {
      const alias = typeAliasNamed(t.typeName.text, t);
      if (alias === undefined) return false;
      t = alias.type;
    } else {
      return false;
    }
  }
  return false;
}
