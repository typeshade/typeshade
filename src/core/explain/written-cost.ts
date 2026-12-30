import type { FuncDecl, SourceSpan } from '../ir/index.js';
import { ArmPaths, armKey } from './arm-paths.js';
import type { Place } from './count.js';
import {
  notCounted,
  NO_OPERATIONS,
  oneOperation,
  operationOf,
  type Operations,
} from './operations.js';
import { branchKeyOf, type MarkedProgram } from './origins.js';
import { turnsFor } from './operation-walk.js';
import { functionAround } from './owners.js';
import { PathWalk } from './path-walk.js';
import { CALLS_ITSELF, type EntryRuns } from './runs.js';

export interface BranchCost {
  readonly span: SourceSpan;
  readonly fn: FuncDecl | undefined;
  readonly inItsArms: Operations;
  readonly arms: readonly (Operations | null)[];
}

export interface WrittenCost {
  readonly operations: Operations;
  readonly branches: readonly BranchCost[] | null;
}

export function writtenCost(
  program: MarkedProgram,
  runs: EntryRuns,
  entry: FuncDecl,
  at: Place,
): WrittenCost {
  const reached = new Set(runs.functions.map((f) => f.decl.span));
  const cycle = program.cycles.find((c) => c.members.some((m) => reached.has(m.span)));
  if (cycle !== undefined) {
    const operations = notCounted({ ...(cycle.places[0] ?? at), reason: CALLS_ITSELF });
    return { operations, branches: null };
  }
  const branches = new Map<string, Pick<BranchCost, 'span' | 'fn'> & { readonly arms: number }>();
  const around = functionAround(program);
  const paths = new ArmPaths(
    at,
    (loop) => turnsFor(program, runs, at, loop, undefined),
    (node, arms) => {
      const { fn, form } = program.originOf(node)!;
      const span = form.branch;
      if (span === undefined) return undefined;
      const key = branchKeyOf(span);
      branches.set(key, {
        span,
        fn: fn.span === undefined ? around(span) : fn,
        arms: Math.max(arms, branches.get(key)?.arms ?? 0),
      });
      return key;
    },
  );
  const walk = new PathWalk(
    {
      functions: program.written,
      valueOf: (node) => {
        const kind = operationOf(node);
        return kind && paths.value({ total: oneOperation(kind), parts: new Map() });
      },
      takesOneArm: (e) =>
        e.cond.type.kind !== 'vec' && program.originOf(e)?.form.takesBothValues !== true,
      continuesItsIf: (s) => program.originOf(s)?.form.continuesItsIf === true,
    },
    paths,
  );
  const whole = walk.ofFunction(entry);
  const { total, parts } = paths.mostOf(whole);
  return {
    operations: total,
    branches: [...branches].map(([key, { span, fn, arms }]) => ({
      span,
      fn,
      inItsArms: parts.get(key) ?? NO_OPERATIONS,
      arms: Array.from({ length: arms }, (_, i) => paths.mostWith(whole, armKey(key, i)) ?? null),
    })),
  };
}
