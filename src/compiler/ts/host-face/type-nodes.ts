import type { SourceFile, TypeNode } from 'typescript/ast';
import {
  isFunctionTypeNode,
  isIdentifier,
  isParenthesizedTypeNode,
  isTypeAliasDeclaration,
  isTypeReferenceNode,
} from 'typescript/ast/is';

export function isFunctionType(t: TypeNode | undefined, sf: SourceFile): boolean {
  if (t === undefined) return false;
  if (isFunctionTypeNode(t)) return true;
  if (isParenthesizedTypeNode(t)) return isFunctionType(t.type, sf);
  if (isTypeReferenceNode(t) && isIdentifier(t.typeName)) {
    const name = t.typeName.text;
    for (const s of sf.statements)
      if (isTypeAliasDeclaration(s) && s.name.text === name) return isFunctionType(s.type, sf);
  }
  return false;
}
