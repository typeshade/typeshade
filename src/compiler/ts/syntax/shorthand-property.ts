import type { Identifier, Node, ShorthandPropertyAssignment } from 'typescript/ast';
import { isIdentifier, isShorthandPropertyAssignment } from 'typescript/ast/is';

export type ShorthandProperty = ShorthandPropertyAssignment & { readonly name: Identifier };

export const isShorthandProperty = (node: Node): node is ShorthandProperty =>
  isShorthandPropertyAssignment(node) && isIdentifier(node.name);
