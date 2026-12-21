import type { Node } from "typescript/ast";
import {
  isCallExpression,
  isPropertyAccessExpression,
  isQualifiedName,
} from "typescript/ast/is";

export function isRightSideOfAccess(node: Node): boolean {
  const parent = node.parent;
  return (
    (isQualifiedName(parent) && parent.right === node) ||
    (isPropertyAccessExpression(parent) && parent.name === node)
  );
}

export function isCallee(identifier: Node): boolean {
  let node = identifier;
  while (isRightSideOfAccess(node)) node = node.parent;
  return isCallExpression(node.parent) && node.parent.expression === node;
}
