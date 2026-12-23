import { SyntaxKind } from 'typescript/ast';
import type { Node } from 'typescript/ast';
import {
  canHaveModifiers,
  isArrowFunction,
  isFunctionExpression,
  isPropertyDeclaration,
} from 'typescript/ast/is';
import { holderOfValue } from '../structs/field-function.js';

const modifiedNode = (node: Node): Node => {
  if (!isArrowFunction(node) && !isFunctionExpression(node)) return node;
  const holder = holderOfValue(node);
  return isPropertyDeclaration(holder) ? holder : node;
};

export const isStaticMember = (node: Node): boolean => {
  const at = modifiedNode(node);
  return (
    (canHaveModifiers(at) ? at.getModifiers() : undefined)?.some(
      (m) => m.kind === SyntaxKind.StaticKeyword,
    ) ?? false
  );
};

export const isReadonlyMember = (node: Node): boolean =>
  (canHaveModifiers(node) ? node.getModifiers() : undefined)?.some(
    (m) => m.kind === SyntaxKind.ReadonlyKeyword,
  ) ?? false;

export type KeywordAccess = 'private' | 'protected';

export function keywordAccessOf(node: Node): KeywordAccess | undefined {
  const mods = canHaveModifiers(node) ? node.getModifiers() : undefined;
  if (mods?.some((m) => m.kind === SyntaxKind.PrivateKeyword)) return 'private';
  if (mods?.some((m) => m.kind === SyntaxKind.ProtectedKeyword)) return 'protected';
  return undefined;
}
