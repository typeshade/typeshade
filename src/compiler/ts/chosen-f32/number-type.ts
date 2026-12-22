import ts from 'typescript';
import { STATED_TYPE } from '../stated-type.js';
import { aliasTargetsOf } from '../type-map/alias-targets.js';

const isAbsence = (type: ts.TypeNode): boolean =>
  type.kind === ts.SyntaxKind.UndefinedKeyword ||
  (ts.isLiteralTypeNode(type) && type.literal.kind === ts.SyntaxKind.NullKeyword);

const isTypeParameterAt = (type: ts.TypeReferenceNode, name: string): boolean =>
  ts.findAncestor(
    type,
    (at) =>
      (ts.isFunctionLike(at) || ts.isClassLike(at)) &&
      at.typeParameters?.some((parameter) => parameter.name.text === name) === true,
  ) !== undefined;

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
  const name = type.typeName.text;
  if (STATED_TYPE.test(name) || isTypeParameterAt(type, name)) return false;
  const target = aliasTargetsOf(type.getSourceFile()).get(name);
  return target !== undefined && next(target);
}

export function statesNoGpuType(type: ts.TypeNode | undefined): boolean {
  return type === undefined || namesOnlyNumber(type, new Set());
}
