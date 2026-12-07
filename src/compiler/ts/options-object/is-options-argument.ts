import ts from 'typescript';
import { declarationOf } from './declared.js';

const UTILITY_TYPES: ReadonlySet<string> = new Set(['Readonly', 'Partial']);

function resolvesToObject(type: ts.TypeNode, trail: readonly string[]): boolean {
  if (ts.isParenthesizedTypeNode(type)) return resolvesToObject(type.type, trail);
  if (ts.isTypeLiteralNode(type)) return true;
  if (ts.isIntersectionTypeNode(type) || ts.isUnionTypeNode(type))
    return type.types.some((part) => resolvesToObject(part, trail));
  if (!ts.isTypeReferenceNode(type) || !ts.isIdentifier(type.typeName)) return false;
  const name = type.typeName.text;
  const declaration = declarationOf(type.getSourceFile(), name);
  if (declaration === undefined)
    return UTILITY_TYPES.has(name) && (type.typeArguments?.length ?? 0) > 0;
  if (trail.includes(name)) return false;
  if (ts.isTypeAliasDeclaration(declaration))
    return resolvesToObject(declaration.type, [...trail, name]);
  return true;
}

export function isOptionsArgument(type: ts.TypeNode): boolean {
  return resolvesToObject(type, []);
}
