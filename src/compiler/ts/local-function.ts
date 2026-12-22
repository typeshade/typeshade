import ts from 'typescript';
import { bare } from './object-reference/places.js';
import { declarationOf } from './lower/closures.js';
import { functionTypeOf } from './lower/function-types.js';

type LocalFunction = ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression;

export function localFunctionNamed(callee: ts.Identifier): LocalFunction | undefined {
  const decl = declarationOf(callee);
  if (decl === undefined || ts.isSourceFile(decl.parent) || ts.isModuleBlock(decl.parent)) {
    return undefined;
  }
  if (ts.isFunctionDeclaration(decl)) return decl.body === undefined ? undefined : decl;
  if (!ts.isVariableDeclaration(decl) || decl.initializer === undefined) return undefined;
  if (!(decl.parent.flags & ts.NodeFlags.Const)) return undefined;
  const value = bare(decl.initializer);
  return ts.isArrowFunction(value) || ts.isFunctionExpression(value) ? value : undefined;
}

export function resultTypeOfParameter(callee: ts.Identifier): ts.TypeNode | undefined {
  const decl = declarationOf(callee);
  if (decl === undefined || !ts.isParameter(decl)) return undefined;
  return functionTypeOf(decl.type)?.type;
}
