import type { Node } from 'typescript/ast';
import { isGetAccessorDeclaration, isSetAccessorDeclaration } from 'typescript/ast/is';

export const accessorHalf = (node: Node): 'get' | 'set' | undefined =>
  isGetAccessorDeclaration(node) ? 'get' : isSetAccessorDeclaration(node) ? 'set' : undefined;
