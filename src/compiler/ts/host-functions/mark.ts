import type { FunctionDeclaration, Node } from 'typescript/ast';
import { attributeNameOf } from '../attribute.js';
import { writtenDecoratorsOf } from '../attribute-types.js';
import { isHostDeclaration } from './declaration.js';

export const isMarkedPure = (node: FunctionDeclaration): boolean =>
  writtenDecoratorsOf(node).some((d) => attributeNameOf(d) === 'pure');

export const isMarkedHostDeclaration = (node: Node): boolean =>
  isHostDeclaration(node) && isMarkedPure(node);
