import {
  isArrowFunction,
  isFunctionDeclaration,
  isFunctionExpression,
  isModuleBlock,
  isParameterDeclaration,
  isSourceFile,
  isVariableDeclaration,
} from 'typescript/ast/is';
import type {
  ArrowFunction,
  FunctionDeclaration,
  FunctionExpression,
  Identifier,
  TypeNode,
} from 'typescript/ast';
import { NodeFlags } from 'typescript/ast';
import { bare } from './object-reference/places.js';
import { declarationOf } from './lower/closures.js';
import { functionTypeOf } from './lower/function-types.js';

type LocalFunction = FunctionDeclaration | ArrowFunction | FunctionExpression;

export function localFunctionNamed(callee: Identifier): LocalFunction | undefined {
  const decl = declarationOf(callee);
  if (decl === undefined || isSourceFile(decl.parent) || isModuleBlock(decl.parent)) {
    return undefined;
  }
  if (isFunctionDeclaration(decl)) return decl.body === undefined ? undefined : decl;
  if (!isVariableDeclaration(decl) || decl.initializer === undefined) return undefined;
  if (!(decl.parent.flags & NodeFlags.Const)) return undefined;
  const value = bare(decl.initializer);
  return isArrowFunction(value) || isFunctionExpression(value) ? value : undefined;
}

export function resultTypeOfParameter(callee: Identifier): TypeNode | undefined {
  const decl = declarationOf(callee);
  if (decl === undefined || !isParameterDeclaration(decl)) return undefined;
  return functionTypeOf(decl.type)?.type;
}
