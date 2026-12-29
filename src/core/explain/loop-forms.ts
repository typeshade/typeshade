import { LEFT } from '../backends/glsl/count-down.js';
import type { FuncDecl, ModuleDecl, Stmt } from '../ir/index.js';
import { eachExpr, eachStmtExpr } from '../ir/visit.js';
import { fnWrites, type FnWrites } from '../passes/effects.js';
import { intConsts, analyzeLoop, type IntConsts } from '../passes/opt/unroll.js';
import { copiesCanReplaceTheLoop, exprNodeCount } from '../passes/opt/unroll/body.js';
import { MAX_UNROLLED_NODES } from '../passes/opt/unroll/copies.js';
import { MAX_TRIP } from '../passes/opt/unroll/trip-count.js';
import type { MarkedProgram, SourceLoop } from './origins.js';
import { turnsOf, type ForStmt } from './turns.js';

export type LoopForm = 'loop' | 'written-out' | 'removed' | 'in-recursion';

export interface LoopInTarget {
  readonly form: LoopForm;
  readonly copies: number;
  readonly why: readonly string[];
}

export const TOO_MANY_TURNS = `more than ${String(MAX_TRIP)} turns`;
export const LEAVES_EARLY = 'a break, a continue or a return in its body';
export const MULTIPLIED = 'its counter is multiplied or divided at each turn';
export const STEPS_OF_RECURSION =
  'its turns are steps of the loop that runs the function, which calls itself';
export const OTHER_FORM = 'the compiler does not write out a loop with this header';
export const TOO_LONG = 'its body is too long to write out once for each turn';
export const LARGE_COPIES =
  'its body and the functions it calls are too large to write out once for each turn';

function whyItStays(loop: ForStmt, source: SourceLoop, writes: FnWrites, consts: IntConsts) {
  const emitted = turnsOf(loop, writes, consts);
  const turns = typeof emitted === 'number' ? emitted : source.turns;
  if (typeof turns !== 'number') return turns.reason;
  if (turns > MAX_TRIP) return TOO_MANY_TURNS;
  if (loop.init.s !== 'var' || !copiesCanReplaceTheLoop(loop.body, loop.init.name, writes))
    return LEAVES_EARLY;
  if (loop.counted !== undefined && loop.counted.op !== 'add') return MULTIPLIED;
  const counted = analyzeLoop(loop, MAX_TRIP, consts);
  if (counted === undefined) return OTHER_FORM;
  const nodes = counted.seq.length * exprNodeCount(loop.body);
  if (nodes > MAX_UNROLLED_NODES && !loop.init.name.startsWith(LEFT)) return TOO_LONG;
  return source.skipsTurns ? LEAVES_EARLY : LARGE_COPIES;
}

export function loopsInTarget(
  program: MarkedProgram,
  target: ModuleDecl,
  reached: readonly FuncDecl[],
): (key: string) => LoopInTarget {
  const kept = new Map<string, { copies: number; why: Set<string> }>();
  const bodiesWithText = new Set<string>();
  const writes = fnWrites(target);
  const consts = intConsts(target);
  const seen = (s: Stmt): void => {
    const source = program.loopOf(s);
    if (s.s === 'for' && source !== undefined) {
      const at = kept.get(source.key) ?? { copies: 0, why: new Set<string>() };
      at.copies++;
      at.why.add(whyItStays(s, source, writes, consts));
      kept.set(source.key, at);
    }
    for (const l of program.originOf(s)?.loops ?? []) bodiesWithText.add(l.key);
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          for (const l of program.originOf(x)?.loops ?? []) bodiesWithText.add(l.key);
        }),
      seen,
    );
  };
  for (const f of reached) f.body.forEach(seen);
  return (key) => {
    const at = kept.get(key);
    if (at !== undefined) return { form: 'loop', copies: at.copies, why: [...at.why] };
    const cycle = program.cycleAround(key);
    if (cycle !== undefined && kept.has(cycle))
      return { form: 'in-recursion', copies: 0, why: [STEPS_OF_RECURSION] };
    return { form: bodiesWithText.has(key) ? 'written-out' : 'removed', copies: 0, why: [] };
  };
}
