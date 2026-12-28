import type { Node } from 'typescript/ast';
import {
  isFunctionDeclaration,
  isParameterDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { functionTypeOf } from '../function-types.js';
import { namesAGeneric } from './generic-alias.js';
import { localFunctionOf } from './model.js';

export function declaresFunction(decl: Node): boolean {
  if (isVariableDeclaration(decl) || isFunctionDeclaration(decl)) {
    return localFunctionOf(decl) !== undefined || namesAGeneric(decl);
  }
  return isParameterDeclaration(decl) && functionTypeOf(decl.type) !== undefined;
}
