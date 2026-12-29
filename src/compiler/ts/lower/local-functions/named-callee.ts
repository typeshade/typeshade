import type { Identifier } from 'typescript/ast';
import { isFunctionExpression } from 'typescript/ast/is';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { LoweringScope } from '../../context.js';
import { classFunctionOf } from '../class-methods/model.js';
import { functionAround, variableRead } from '../closures.js';
import { declaresFunction } from './declares-function.js';

export function namesAVariable(id: Identifier, scope: LoweringScope): boolean {
  const decl = variableRead(id);
  if (decl !== undefined && !declaresFunction(decl)) {
    if (isFunctionExpression(decl) || functionAround(decl) !== undefined) return true;
  }
  return scope.localFunctions()?.has(id.text) !== true && scope.resolve(id.text) !== undefined;
}

export function namedCallee(id: Identifier, scope: LoweringScope): FuncDecl | undefined {
  if (namesAVariable(id, scope)) return undefined;
  const found = scope.resolveCallee(id.text);
  const isOfAClass = found !== undefined && classFunctionOf(found) !== undefined;
  return isOfAClass && scope.genericName(id.text) !== undefined ? undefined : found;
}
