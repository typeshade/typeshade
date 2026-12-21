import { SyntaxKind } from 'typescript/ast';
import type { Node } from 'typescript/ast';
import { canHaveModifiers } from 'typescript/ast/is';

export const isStaticMember = (node: Node): boolean =>
  (canHaveModifiers(node) ? node.getModifiers() : undefined)?.some(
    (m) => m.kind === SyntaxKind.StaticKeyword,
  ) ?? false;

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
