import { SyntaxKind } from 'typescript/ast';
import type { TypeNode, TypeReferenceNode } from 'typescript/ast';
import {
  findAncestor,
  isArrayTypeNode,
  isClassLikeDeclaration,
  isIdentifier,
  isLiteralTypeNode,
  isNamedTupleMember,
  isParenthesizedTypeNode,
  isTupleTypeNode,
  isTypeOperatorNode,
  isTypeReferenceNode,
  isUnionTypeNode,
} from 'typescript/ast/is';
import { isCodeSignature } from '../syntax/code-signature.js';
import { STATED_TYPE } from '../stated-type.js';
import { aliasTargetsOf } from '../type-map/alias-targets.js';

const isAbsence = (type: TypeNode): boolean =>
  type.kind === SyntaxKind.UndefinedKeyword ||
  (isLiteralTypeNode(type) && type.literal.kind === SyntaxKind.NullKeyword);

const isTypeParameterAt = (type: TypeReferenceNode, name: string): boolean =>
  findAncestor(
    type,
    (at) =>
      (isCodeSignature(at) || isClassLikeDeclaration(at)) &&
      at.typeParameters?.some((parameter) => parameter.name.text === name) === true,
  ) !== undefined;

function namesOnlyNumber(type: TypeNode, seen: ReadonlySet<TypeNode>): boolean {
  if (seen.has(type)) return false;
  const next = (at: TypeNode): boolean => namesOnlyNumber(at, new Set([...seen, type]));
  if (type.kind === SyntaxKind.NumberKeyword) return true;
  if (isParenthesizedTypeNode(type) || isTypeOperatorNode(type)) return next(type.type);
  if (isNamedTupleMember(type)) return next(type.type);
  if (isArrayTypeNode(type)) return next(type.elementType);
  if (isTupleTypeNode(type)) return type.elements.every(next);
  if (isUnionTypeNode(type)) {
    const present = type.types.filter((member) => !isAbsence(member));
    return present.length > 0 && present.every(next);
  }
  if (!isTypeReferenceNode(type) || !isIdentifier(type.typeName)) return false;
  const name = type.typeName.text;
  if (STATED_TYPE.test(name) || isTypeParameterAt(type, name)) return false;
  const target = aliasTargetsOf(type.getSourceFile()).get(name);
  return target !== undefined && next(target);
}

export function statesNoGpuType(type: TypeNode | undefined): boolean {
  return type === undefined || namesOnlyNumber(type, new Set());
}
