import {
  canHaveDecorators,
  isAccessorDeclaration,
  isClassLikeDeclaration,
  isDecorator,
  isFunctionLike as isFunctionLikeOrJSDoc,
  isGetAccessorDeclaration,
  isMethodSignatureDeclaration,
  isParameterDeclaration,
  isPropertySignatureDeclaration,
  isSetAccessorDeclaration,
  isStringLiteralLikeNode,
  isTypeAssertion,
} from 'typescript/ast';
import type { Decorator, Modifier, Node, NodeArray, SignatureDeclaration } from 'typescript/ast';

export const isParameter = isParameterDeclaration;
export const isClassLike = isClassLikeDeclaration;
export const isPropertySignature = isPropertySignatureDeclaration;
export const isMethodSignature = isMethodSignatureDeclaration;
export const isStringLiteralLike = isStringLiteralLikeNode;
export const isTypeAssertionExpression = isTypeAssertion;
export const isGetAccessor = isGetAccessorDeclaration;
export const isSetAccessor = isSetAccessorDeclaration;
export const isAccessor = isAccessorDeclaration;
export const isFunctionLike = isFunctionLikeOrJSDoc as (
  node: Node | undefined,
) => node is SignatureDeclaration;

export function forEachChild<T>(
  node: Node,
  cbNode: (node: Node) => T | undefined,
  cbNodes?: (nodes: NodeArray<Node>) => T | undefined,
): T | undefined {
  return node.forEachChild(
    cbNode as (node: Node) => T,
    cbNodes as ((nodes: NodeArray<Node>) => T) | undefined,
  );
}

export function getModifiers(node: Node): readonly Modifier[] | undefined {
  return node.getModifiers();
}

export function getDecorators(node: Node): readonly Decorator[] | undefined {
  if (!canHaveDecorators(node)) return undefined;
  const decorators = node.modifiers?.filter(isDecorator);
  return decorators && decorators.length > 0 ? decorators : undefined;
}
