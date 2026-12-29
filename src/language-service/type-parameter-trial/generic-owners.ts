import type { Node, NodeArray, TypeParameterDeclaration } from 'typescript/ast';
import { isClassLikeDeclaration, isFunctionLike, isTypeNode } from 'typescript/ast/is';

export interface GenericOwner extends Node {
  readonly typeParameters: NodeArray<TypeParameterDeclaration>;
}

const isGenericOwner = (node: Node): node is GenericOwner =>
  (isFunctionLike(node) || isClassLikeDeclaration(node)) &&
  !isTypeNode(node) &&
  'typeParameters' in node &&
  node.typeParameters !== undefined;

export function ancestorsOf(node: Node): Node[] {
  const found: Node[] = [];
  for (let at: Node | undefined = node; at !== undefined; at = at.parent) found.push(at);
  return found;
}

export const genericOwnersAround = (node: Node): GenericOwner[] =>
  ancestorsOf(node).filter(isGenericOwner);
