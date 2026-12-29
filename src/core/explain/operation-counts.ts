import type { FuncDecl, ModuleDecl } from '../ir/index.js';
import { fnWrites } from '../passes/effects.js';
import { intConsts } from '../passes/opt/unroll.js';
import type { Place } from './count.js';
import {
  totalOf,
  walkOperations,
  type ByOwner,
  type LoopTurns,
  type Walked,
} from './operation-walk.js';
import { notCounted, type Operations } from './operations.js';
import type { MarkedProgram } from './origins.js';
import type { Owner, Owners } from './owners.js';
import { CALLS_ITSELF, type EntryRuns } from './runs.js';
import { NOT_COUNTED, RECURSION, turnsOf, type ForStmt, type Turns } from './turns.js';

export interface TargetModule {
  readonly module: ModuleDecl;
  readonly functions: readonly FuncDecl[];
  readonly entry: FuncDecl;
}

export function writtenOperations(
  program: MarkedProgram,
  runs: EntryRuns,
  entry: FuncDecl,
  at: Place,
): Operations {
  const reached = new Set(runs.functions.map((f) => f.decl.span));
  const cycle = program.cycles.find((c) => c.members.some((m) => reached.has(m.span)));
  if (cycle !== undefined) return notCounted({ ...(cycle.places[0] ?? at), reason: CALLS_ITSELF });
  const source = walkOperations(
    {
      functions: program.written,
      owners: undefined,
      at,
      loopKey: () => undefined,
      turnsOf: (loop) => turnsFor(program, runs, at, loop, undefined),
    },
    entry,
  );
  return totalOf([...source.byOwner.values()], at);
}

function turnsFor(
  program: MarkedProgram,
  runs: EntryRuns,
  at: Place,
  loop: ForStmt,
  emitted: Turns | undefined,
): LoopTurns {
  const source = program.loopOf(loop);
  const written = source?.turns;
  const recursion = typeof written === 'object' && written.reason === RECURSION;
  if (!recursion && typeof emitted === 'number') return { turns: emitted };
  if (typeof written === 'number') return { turns: written };
  const { file, line } = runs.loops.find((l) => l.key === source?.key)?.at[0] ?? at;
  const uncounted = typeof emitted === 'object' ? emitted.reason : NOT_COUNTED;
  return { once: { file, line, reason: written?.reason ?? uncounted } };
}

export function targetOperations(
  program: MarkedProgram,
  runs: EntryRuns,
  owners: Owners,
  { module, functions, entry }: TargetModule,
  at: Place,
): Walked {
  const writes = fnWrites(module);
  const consts = intConsts(module);
  return walkOperations(
    {
      functions,
      owners,
      at,
      loopKey: (loop) => program.loopOf(loop)?.key,
      turnsOf: (loop) => turnsFor(program, runs, at, loop, turnsOf(loop, writes, consts)),
    },
    entry,
  );
}

export function byRow(
  byOwner: ByOwner,
  rows: ReadonlySet<Owner>,
  at: Place,
): { readonly total: Operations; readonly outsideRows: Operations } {
  const outside = [...byOwner].filter(([owner]) => !rows.has(owner)).map(([, o]) => o);
  return {
    total: totalOf([...byOwner.values()], at),
    outsideRows: totalOf(outside, at),
  };
}
