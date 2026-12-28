import type { Node } from 'typescript/ast';
import {
  findAncestor,
  isArrowFunction,
  isClassStaticBlockDeclaration,
  isFunctionLike,
  isPropertyDeclaration,
  isSourceFile,
} from 'typescript/ast/is';

const givesThis = (n: Node): boolean =>
  (isFunctionLike(n) && !isArrowFunction(n)) ||
  isPropertyDeclaration(n) ||
  isClassStaticBlockDeclaration(n) ||
  isSourceFile(n);

export const ownerOfThis = (at: Node): Node => findAncestor(at, givesThis) ?? at.getSourceFile();
