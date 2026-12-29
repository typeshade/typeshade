// Why: WGSL's `derivative_uniformity` rule (wgsl.txt:17477-17482) and Tint, measured on Chromium 141 and 153,
// set every threshold below: a derivative is refused only in definitely non-uniform flow,
// a barrier unless the flow is definitely uniform.

import type { FuncDecl, ModuleDecl } from '../ir/nodes.js';
import { stageOf } from '../ir/nodes.js';
import type {
  NonUniformSource,
  UniformityViolation,
  Known,
  UniformitySource,
} from './uniformity/types.js';
import { joinArgument } from './uniformity/choice.js';
import { joinKnown, sameArgs } from './uniformity/lattice.js';
import { callersFirst, choosesByTag } from './uniformity/callers-first.js';
import { callsOf, returnDependencies } from './uniformity/summary.js';
import { hostCallersOf } from './host-calls.js';
import { ExprBranches } from './uniformity/branch-of.js';
import { walkFunction } from './uniformity/walk.js';
export type {
  Uniformity,
  Via,
  UniformityViolation,
  UniformityObservation,
  UniformitySource,
} from './uniformity/types.js';

export function uniformityViolations(
  m: ModuleDecl,
  source: UniformitySource = {},
): UniformityViolation[] {
  const byName = new Map(m.funcs.map((f) => [f.name, f]));
  const sourceOf = (name: string): NonUniformSource | undefined => {
    const v = (m.vars ?? []).find((x) => x.name === name);
    if (v !== undefined) return v.space === 'workgroup' ? 'memory' : 'module variable';
    const b = m.bindings.find((x) => x.name === name);
    return b?.space === 'storage' && b.access === 'read_write' ? 'memory' : undefined;
  };

  const callers = hostCallersOf(m);
  const retDeps = returnDependencies(m, byName, sourceOf, callers);
  const branches = new ExprBranches(m, callers);
  const isEntry = (name: string): boolean => {
    const f = byName.get(name);
    return f !== undefined && stageOf(f) !== undefined;
  };
  const entrySeed = (name: string): Known =>
    isEntry(name) ? { at: 'uniform', why: 'the entry' } : { at: 'uniform', why: 'no call of it' };

  const seedArgs = (name: string, positions: readonly Known[]): Map<string, Known> => {
    const f = byName.get(name);
    const out = new Map<string, Known>();
    if (f === undefined) return out;
    f.params.forEach((p, i) => {
      const at = positions[i];
      if (at !== undefined) out.set(p.name, at);
    });
    return out;
  };

  type Reached = Map<string, Known>;
  type Handed = Map<string, readonly Known[]>;
  const recordInto =
    (at: Reached, args: Handed) =>
    (callee: string, reached: Known, given: readonly Known[]): void => {
      if (!byName.has(callee) || isEntry(callee)) return;
      const prior = at.get(callee);
      at.set(
        callee,
        prior === undefined
          ? reached
          : {
              ...joinKnown(prior, reached),
              unproven: prior.unproven ?? reached.unproven,
            },
      );
      const priorArgs = args.get(callee);
      args.set(
        callee,
        priorArgs === undefined
          ? given
          : given.map((a, i) => {
              const p = priorArgs[i];
              return p === undefined ? a : joinArgument(p, a);
            }),
      );
    };
  const walkFrom = (
    f: FuncDecl,
    start: Known | undefined,
    args: readonly Known[] | undefined,
    record: ReturnType<typeof recordInto>,
  ): void =>
    walkFunction(m, f, start, seedArgs(f.name, args ?? []), retDeps, branches, source, [], record);

  let startAt: Reached = new Map(m.funcs.map((f) => [f.name, entrySeed(f.name)]));
  let startArgs: Handed = new Map();
  const calls = new Map(m.funcs.map((f) => [f.name, callsOf(f, byName)]));
  const causeDecidesARewrite = choosesByTag(m.funcs);
  const inOrder = causeDecidesARewrite ? undefined : callersFirst(m.funcs, calls);
  if (inOrder !== undefined) {
    type Recorded = Parameters<ReturnType<typeof recordInto>>;
    const recordedBy = new Map<string, Recorded[]>();
    const callersOf = new Map<string, FuncDecl[]>(m.funcs.map((f) => [f.name, []]));
    for (const f of m.funcs)
      for (const name of new Set(calls.get(f.name)!.map((c) => c.fn))) callersOf.get(name)!.push(f);
    for (const f of inOrder) {
      const [at, args]: [Reached, Handed] = [new Map(), new Map()];
      const record = recordInto(at, args);
      for (const caller of callersOf.get(f.name)!)
        for (const call of recordedBy.get(caller.name)!) if (call[0] === f.name) record(...call);
      startAt.set(f.name, at.get(f.name) ?? entrySeed(f.name));
      if (args.has(f.name)) startArgs.set(f.name, args.get(f.name)!);
      const own: Recorded[] = [];
      walkFrom(f, startAt.get(f.name), startArgs.get(f.name), (...call) => own.push(call));
      recordedBy.set(f.name, own);
    }
  } else {
    for (let round = 0; round <= m.funcs.length + 1; round++) {
      const [next, nextArgs]: [Reached, Handed] = [new Map(), new Map()];
      const record = recordInto(next, nextArgs);
      for (const f of m.funcs) walkFrom(f, startAt.get(f.name), startArgs.get(f.name), record);
      for (const f of m.funcs) if (!next.has(f.name)) next.set(f.name, entrySeed(f.name));
      const settled =
        m.funcs.every((f) => {
          const [now, before] = [next.get(f.name), startAt.get(f.name)];
          return now?.at === before?.at && !now?.unproven === !before?.unproven;
        }) && m.funcs.every((f) => sameArgs(nextArgs.get(f.name), startArgs.get(f.name)));
      startAt = next;
      startArgs = nextArgs;
      if (settled) break;
    }
  }

  const found: UniformityViolation[] = [];
  for (const f of m.funcs) {
    walkFunction(
      m,
      f,
      startAt.get(f.name),
      seedArgs(f.name, startArgs.get(f.name) ?? []),
      retDeps,
      branches,
      source,
      found,
      () => undefined,
      source.observe,
    );
  }
  const byCall = new Map<string, UniformityViolation>();
  for (const v of found) {
    const at = v.span === undefined ? `-|${v.cause}|${v.via}` : String(v.span.start);
    byCall.set(`${v.fn}|${v.callee}|${v.kind}|${at}`, v);
  }
  return [...byCall.values()];
}
