import type { ModuleDecl } from '../../ir/index.js';
import { bodyHasRaw } from './expr-utils.js';
import { memberFold } from './member-fold.js';
import { constFold } from './const-fold.js';
import { fixpointWhere, LEVEL_PASSES, splitFoldedStructs } from './optimize.js';
import { readsStructConstruct } from './sroa/structs.js';

export function foldInlinedStructs(m: ModuleDecl): ModuleDecl {
  const readers = new Set(m.funcs.filter((f) => !bodyHasRaw(f.body) && readsStructConstruct(m, f)));
  if (readers.size === 0) return m;
  const passes = [memberFold, splitFoldedStructs, constFold, ...LEVEL_PASSES.O1];
  return fixpointWhere(m, (f) => readers.has(f), passes);
}
