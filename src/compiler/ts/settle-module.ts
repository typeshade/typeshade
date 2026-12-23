import type { ConstDecl, FuncDecl, ModuleVarDecl } from '../../core/ir/nodes.js';
import { computeLiteralDoubles } from './literal-doubles.js';
import { settleConstants } from './settle-constants.js';

export function settleModule(
  funcs: FuncDecl[],
  consts: ConstDecl[],
  vars: readonly ModuleVarDecl[],
): ModuleVarDecl[] {
  computeLiteralDoubles(funcs, consts);
  return settleConstants(funcs, consts, vars);
}
