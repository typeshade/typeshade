import type { Identifier } from 'typescript/ast';
import { isFunctionExpression } from 'typescript/ast/is';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { LoweringScope } from '../../context.js';
import { functionAround, variableRead } from '../closures.js';
import { declaresFunction } from './declares-function.js';

export function namesAVariable(id: Identifier, scope: LoweringScope): boolean {
  const decl = variableRead(id);
  if (decl !== undefined && !declaresFunction(decl)) {
    if (isFunctionExpression(decl) || functionAround(decl) !== undefined) return true;
  }
  return scope.localFunctions()?.has(id.text) !== true && scope.resolve(id.text) !== undefined;
}

export const namedCallee = (id: Identifier, scope: LoweringScope): FuncDecl | undefined =>
  namesAVariable(id, scope) ? undefined : scope.resolveCallee(id.text);
