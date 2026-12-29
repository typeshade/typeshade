import type { SourceFile } from 'typescript/ast';
import type { ConstDecl, FuncDecl, ModuleDecl, ModuleVarDecl } from '../../core/ir/nodes.js';
import { renamedOf } from './host-functions/registry.js';
import { computeLiteralDoubles } from './literal-doubles.js';
import { settleMadeNumbers } from './lower/made-array/settle-numbers.js';
import { settleConstants } from './settle-constants.js';
import { settleMadeNames } from './settle-made-names.js';

export function settleModule(
  sourceFile: SourceFile,
  module: ModuleDecl,
  funcs: FuncDecl[],
  consts: ConstDecl[],
): ModuleVarDecl[] {
  computeLiteralDoubles(funcs, consts);
  settleMadeNumbers(funcs);
  const vars = settleConstants(funcs, consts, module.vars ?? []);
  settleMadeNames({ ...module, funcs, consts, vars }, renamedOf(sourceFile).values());
  return vars;
}
