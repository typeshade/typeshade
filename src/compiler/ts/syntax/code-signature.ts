import type { Node, SignatureDeclaration } from 'typescript/ast';
import { isFunctionLike, isJSDocSignature } from 'typescript/ast/is';

export const isCodeSignature = (node: Node): node is SignatureDeclaration =>
  isFunctionLike(node) && !isJSDocSignature(node);
