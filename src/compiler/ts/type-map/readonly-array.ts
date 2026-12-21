import { SyntaxKind } from 'typescript/ast';
import type { ArrayTypeNode, TypeNode, TypeOperatorNode, TypeReferenceNode } from 'typescript/ast';
import {
  isArrayTypeNode,
  isIdentifier,
  isTypeOperatorNode,
  isTypeReferenceNode,
} from 'typescript/ast/is';

export type ReadonlyArrayOperator = TypeOperatorNode & { readonly type: ArrayTypeNode };

export function isReadonlyArrayOperator(node: TypeNode): node is ReadonlyArrayOperator {
  return (
    isTypeOperatorNode(node) &&
    node.operator === SyntaxKind.ReadonlyKeyword &&
    isArrayTypeNode(node.type)
  );
}

export function isReadonlyArrayReference(node: TypeNode): node is TypeReferenceNode {
  return (
    isTypeReferenceNode(node) &&
    isIdentifier(node.typeName) &&
    node.typeName.text === 'ReadonlyArray' &&
    node.typeArguments?.length === 1
  );
}
