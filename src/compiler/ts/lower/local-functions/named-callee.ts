import type { Identifier } from 'typescript/ast';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { LoweringScope } from '../../context.js';
import { functionAround, readsAnExpressionName, variableRead } from '../closures.js';
import { declaresFunction } from './model.js';

export function namesAVariable(id: Identifier, scope: LoweringScope): boolean {
  if (readsAnExpressionName(id)) return true;
  const decl = variableRead(id);
  if (decl !== undefined && functionAround(decl) !== undefined && !declaresFunction(decl)) {
    return true;
  }
  return scope.localFunctions()?.has(id.text) !== true && scope.resolve(id.text) !== undefined;
}

export const namedCallee = (id: Identifier, scope: LoweringScope): FuncDecl | undefined =>
  namesAVariable(id, scope) ? undefined : scope.resolveCallee(id.text);
