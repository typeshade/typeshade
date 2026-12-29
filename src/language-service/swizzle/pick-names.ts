import { SWIZZLE_NAME } from '../../core/ir/lanes.js';
import type { Identifier, Node, StringLiteralLikeNode } from 'typescript/ast';
import {
  isBindingElement,
  isElementAccessExpression,
  isIdentifier,
  isInterfaceDeclaration,
  isObjectBindingPattern,
  isPropertyAccessExpression,
  isPropertySignatureDeclaration,
  isStringLiteralLikeNode,
} from 'typescript/ast/is';
import { VEC_TYPE_ELEM } from '../ambient/vector-types.js';

export type PickName = Identifier | StringLiteralLikeNode;

export function isPickText(text: string): boolean {
  return text.length > 1 && SWIZZLE_NAME.test(text);
}

export function isPickName(node: Node): node is PickName {
  return (isIdentifier(node) || isStringLiteralLikeNode(node)) && isPickText(node.text);
}

export function receiverNodeOf(name: PickName): Node | undefined {
  const { parent } = name;
  if (isPropertyAccessExpression(parent) && parent.name === name) return parent.expression;
  if (isElementAccessExpression(parent) && parent.argumentExpression === name)
    return parent.expression;
  if (
    isBindingElement(parent) &&
    isObjectBindingPattern(parent.parent) &&
    (parent.propertyName ?? parent.name) === name
  )
    return parent.parent;
  const mergesIntoVector =
    isPropertySignatureDeclaration(parent) &&
    parent.name === name &&
    isInterfaceDeclaration(parent.parent) &&
    VEC_TYPE_ELEM.has(parent.parent.name.text);
  return mergesIntoVector ? parent.parent : undefined;
}
