import type { Backend } from '../backend.js';
import type { FuncDecl, ModuleDecl, SourceSpan } from '../ir/index.js';
import { fnWrites } from '../passes/effects.js';
import { intConsts } from '../passes/opt/unroll.js';
import type { Place } from './count.js';
import type { Flow } from './flow.js';
import { FlowPaths, type LoopTurns } from './flow-paths.js';
import { operationsMeasure, sheetMeasure, type Sheet } from './measures.js';
import { NO_OPERATIONS, oneOperation, operationOf, sizeOf, type Operations } from './operations.js';
import type { MarkedProgram } from './origins.js';
import { NO_LINE, type Owner, type Owners } from './owners.js';
import { PathWalk } from './path-walk.js';
import type { EntryRuns } from './runs.js';
import { writesOneArm } from './target-text.js';
import { NOT_COUNTED, turnsOf, type ForStmt, type Turns } from './turns.js';

export interface TargetModule {
  readonly module: ModuleDecl;
  readonly functions: readonly FuncDecl[];
  readonly entry: FuncDecl;
}

export interface CountedTarget {
  readonly total: Operations;
  readonly outsideRows: Operations;
  readonly ofFunction: (owner: Owner) => Operations;
  readonly inOneTurn: ReadonlyMap<string, Operations>;
  readonly bothArmsOf: readonly SourceSpan[];
}

export function turnsFor(
  program: MarkedProgram,
  runs: EntryRuns,
  at: Place,
  loop: ForStmt,
  emitted: Turns | undefined,
): LoopTurns {
  const source = program.loopOf(loop);
  const written = source?.turns;
  if (typeof emitted === 'number') return { turns: emitted, at };
  if (typeof written === 'number') return { turns: written, at };
  const { file, line } = runs.loops.find((l) => l.key === source?.key)?.at[0] ?? at;
  const uncounted = typeof emitted === 'object' ? emitted.reason : NOT_COUNTED;
  return { once: { file, line, reason: written?.reason ?? uncounted } };
}

export function targetOperations(
  program: MarkedProgram,
  runs: EntryRuns,
  owners: Owners,
  rows: ReadonlySet<Owner>,
  { module, functions, entry }: TargetModule,
  backend: Backend,
  at: Place,
): CountedTarget {
  const writes = fnWrites(module);
  const consts = intConsts(module);
  const steps = new Set(program.cycles.map((c) => c.loop.key));
  const inOneTurn = new Map<string, Operations>();
  const bothArmsOf = new Set<SourceSpan>();
  const { oneOf } = operationsMeasure(at);
  const paths = new FlowPaths<Sheet>(
    sheetMeasure(at),
    (loop) => turnsFor(program, runs, at, loop, turnsOf(loop, writes, consts)),
    (loop, turn) => {
      const key = program.loopOf(loop)?.key;
      if (key !== undefined)
        inOneTurn.set(key, oneOf(inOneTurn.get(key) ?? NO_OPERATIONS, mostOf(turn).total));
    },
  );
  const mostOf = (f: Flow<Sheet>): Sheet => paths.flows.most(f)!;
  const walk = new PathWalk<Flow<Sheet>>(
    {
      functions,
      owners,
      valueOf: (node, owner) => {
        const kind = operationOf(node);
        if (kind === undefined) return undefined;
        const total = oneOperation(kind);
        return { next: { total, parts: new Map([[rows.has(owner) ? owner : NO_LINE, total]]) } };
      },
      takesOneArm: writesOneArm(module, backend),
      continuesItsIf: () => false,
      runsSteps: (loop) => steps.has(program.loopOf(loop)?.key ?? ''),
      bothComputed: (choice, arms) => {
        const branch = program.originOf(choice)?.form.branch;
        if (branch !== undefined && arms.some((a) => sizeOf(mostOf(a).total) > 0))
          bothArmsOf.add(branch);
      },
    },
    paths,
  );
  const { total, parts } = mostOf(walk.ofFunction(entry));
  return {
    total,
    outsideRows: parts.get(NO_LINE) ?? NO_OPERATIONS,
    ofFunction: (owner) => parts.get(owner) ?? NO_OPERATIONS,
    inOneTurn,
    bothArmsOf: [...bothArmsOf],
  };
}
