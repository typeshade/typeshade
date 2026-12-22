import type { Identifier, Node, StringLiteralLikeNode } from 'typescript/ast';
import {
  isCallExpression,
  isDecorator,
  isIdentifier,
  isStringLiteralLikeNode,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import { isBuiltinTypeLiteral } from '../../compiler/ts/attribute-types.js';

export function isBuiltinStringLiteral(node: Node): node is StringLiteralLikeNode {
  if (!isStringLiteralLikeNode(node)) return false;
  if (isBuiltinTypeLiteral(node)) return true;
  const call = node.parent;
  return (
    isCallExpression(call) &&
    isIdentifier(call.expression) &&
    call.expression.text === 'builtin' &&
    call.arguments[0] === node
  );
}

export function isAttributeName(node: Node): node is Identifier {
  if (!isIdentifier(node)) return false;
  const parent = node.parent;
  if (isDecorator(parent) && parent.expression === node) return true;
  return isCallExpression(parent) && parent.expression === node && isDecorator(parent.parent);
}

export function isTypeName(node: Node): node is Identifier {
  return isIdentifier(node) && isTypeReferenceNode(node.parent) && node.parent.typeName === node;
}
