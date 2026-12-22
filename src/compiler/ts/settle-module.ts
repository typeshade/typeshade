import type { ConstDecl, FuncDecl, ModuleVarDecl } from '../../core/ir/nodes.js';
import { settleLargeZeros } from './large-zero/settle.js';
import { computeLiteralDoubles } from './literal-doubles.js';

export function settleModule(
  funcs: FuncDecl[],
  consts: ConstDecl[],
  vars: readonly ModuleVarDecl[],
): ModuleVarDecl[] {
  computeLiteralDoubles(funcs, consts);
  return settleLargeZeros(funcs, consts, vars);
}
