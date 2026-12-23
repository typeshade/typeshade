import type { Stmt } from '../ir/index.js';
import type { FnWrites } from '../passes/effects.js';
import { collectMutatedRoots } from '../passes/opt/expr-utils.js';
import { analyzeLoop, type IntConsts } from '../passes/opt/unroll.js';

export const NOT_COUNTED = 'the compiler cannot count its turns';
export const COUNTER_CHANGED = 'its body changes its counter';
export const RECURSION = 'it runs a function that calls itself';

export type ForStmt = Extract<Stmt, { s: 'for' }>;

export type Turns = number | { readonly reason: string };

function changesItsCounter(loop: ForStmt, writes: FnWrites): boolean {
  if (loop.init.s !== 'var') return true;
  const changed = new Set<string>();
  collectMutatedRoots(loop.body, changed, writes);
  return changed.has(loop.init.name);
}

export function turnsOf(loop: ForStmt, writes: FnWrites, consts: IntConsts): Turns {
  const turns = loop.counted?.trips ?? analyzeLoop(loop, Infinity, consts)?.seq.length;
  if (turns === undefined) return { reason: NOT_COUNTED };
  return changesItsCounter(loop, writes) ? { reason: COUNTER_CHANGED } : turns;
}
