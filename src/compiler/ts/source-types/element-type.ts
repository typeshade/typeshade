import type { Identifier, TypeNode } from 'typescript/ast';
import {
  isArrayTypeNode,
  isIdentifier,
  isParenthesizedTypeNode,
  isTupleTypeNode,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import { isReadonlyArrayOperator } from '../type-map/readonly-array.js';

export interface NamedSourceType {
  readonly kind: 'named';
  readonly name: Identifier;
}

export type SourceType = TypeNode | NamedSourceType;

export function elementType(type: SourceType | undefined): TypeNode | undefined {
  if (type?.kind === 'named') return undefined;
  let at = type;
  while (at !== undefined && isParenthesizedTypeNode(at)) at = at.type;
  while (
    at !== undefined &&
    isTypeReferenceNode(at) &&
    isIdentifier(at.typeName) &&
    ['uniform', 'storage', 'workgroup'].includes(at.typeName.text)
  )
    at = at.typeArguments?.[0];
  if (at === undefined) return undefined;
  if (isReadonlyArrayOperator(at)) return at.type.elementType;
  if (isArrayTypeNode(at)) return at.elementType;
  if (isTupleTypeNode(at)) return at.elements[0];
  if (
    isTypeReferenceNode(at) &&
    isIdentifier(at.typeName) &&
    ['array', 'Array', 'ReadonlyArray'].includes(at.typeName.text)
  )
    return at.typeArguments?.[0];
  return undefined;
}
