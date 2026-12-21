import type { Declaration, Node } from "typescript/ast";
import {
  isCallExpression,
  isClassElement,
  isClassLikeDeclaration,
  isModifierLike,
  isDecorator,
  isExportDeclaration,
  isExpressionWithTypeArguments,
  isIdentifier,
  isImportDeclaration,
  isInterfaceDeclaration,
  isLiteralExpression,
  isBindingElement,
  isObjectBindingPattern,
  isObjectLiteralExpression,
  isPropertyAssignment,
  isShorthandPropertyAssignment,
  isPropertyAccessExpression,
  isSourceFile,
  isTemplateLiteralToken,
  isTypeAliasDeclaration,
  isTypeLiteralNode,
  isTypeNode,
} from "typescript/ast/is";
import { getNameOfDeclaration } from "typescript/ast/utils";

export function isAttributeSlot(slot: Node): boolean {
  if (isDecorator(slot)) return true;
  if (!isIdentifier(slot)) return false;
  const parent = slot.parent;
  if (isDecorator(parent) && parent.expression === slot) return true;
  return (
    isCallExpression(parent) &&
    parent.expression === slot &&
    isDecorator(parent.parent)
  );
}

function isInsideTypeOrDirective(slot: Node): boolean {
  for (
    let node: Node | undefined = slot;
    node !== undefined && !isSourceFile(node);
    node = node.parent
  ) {
    if (
      isTypeNode(node) ||
      isExpressionWithTypeArguments(node) ||
      isDecorator(node)
    )
      return true;
    if (isImportDeclaration(node) || isExportDeclaration(node)) return true;
    if (isTypeAliasDeclaration(node) || isInterfaceDeclaration(node))
      return true;
  }
  return false;
}

export function isExpressionSlot(slot: Node): boolean {
  if (isLiteralExpression(slot) || isTemplateLiteralToken(slot)) return false;
  if (
    isClassLikeDeclaration(slot) ||
    isInterfaceDeclaration(slot) ||
    isTypeLiteralNode(slot)
  )
    return false;
  if (isInsideTypeOrDirective(slot)) return false;
  if (isIdentifier(slot)) {
    const parent = slot.parent;
    if (isPropertyAccessExpression(parent) && parent.name === slot)
      return false;
    if (getNameOfDeclaration(parent as Declaration) === slot) return false;
  }
  return true;
}

export function isObjectLiteralNameSlot(slot: Node): boolean {
  const parent = slot.parent;
  return (
    isObjectLiteralExpression(slot) ||
    isObjectLiteralExpression(parent) ||
    ((isPropertyAssignment(parent) || isShorthandPropertyAssignment(parent)) &&
      parent.name === slot)
  );
}

export function isClassMemberSlot(slot: Node): boolean {
  if (isClassLikeDeclaration(slot) || isClassElement(slot)) return true;
  const owner = slot.parent;
  return (
    isClassElement(owner) &&
    ((owner as { name?: Node }).name === slot || isModifierLike(slot))
  );
}

export function isBindingPatternSlot(slot: Node): boolean {
  const parent = slot.parent;
  return (
    isObjectBindingPattern(slot) ||
    isObjectBindingPattern(parent) ||
    (isBindingElement(parent) &&
      parent.name === slot &&
      isObjectBindingPattern(parent.parent))
  );
}
