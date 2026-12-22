import ts from 'typescript';
import { aliasTargetsOf } from '../type-map/alias-targets.js';

const isAbsence = (type: ts.TypeNode): boolean =>
  type.kind === ts.SyntaxKind.UndefinedKeyword ||
  (ts.isLiteralTypeNode(type) && type.literal.kind === ts.SyntaxKind.NullKeyword);

function namesOnlyNumber(type: ts.TypeNode, seen: ReadonlySet<ts.TypeNode>): boolean {
  if (seen.has(type)) return false;
  const next = (at: ts.TypeNode): boolean => namesOnlyNumber(at, new Set([...seen, type]));
  if (type.kind === ts.SyntaxKind.NumberKeyword) return true;
  if (ts.isParenthesizedTypeNode(type) || ts.isTypeOperatorNode(type)) return next(type.type);
  if (ts.isNamedTupleMember(type)) return next(type.type);
  if (ts.isArrayTypeNode(type)) return next(type.elementType);
  if (ts.isTupleTypeNode(type)) return type.elements.every(next);
  if (ts.isUnionTypeNode(type)) {
    const present = type.types.filter((member) => !isAbsence(member));
    return present.length > 0 && present.every(next);
  }
  if (!ts.isTypeReferenceNode(type) || !ts.isIdentifier(type.typeName)) return false;
  const target = aliasTargetsOf(type.getSourceFile()).get(type.typeName.text);
  return target !== undefined && next(target);
}

export function statesNoGpuType(type: ts.TypeNode | undefined): boolean {
  return type === undefined || namesOnlyNumber(type, new Set());
}
