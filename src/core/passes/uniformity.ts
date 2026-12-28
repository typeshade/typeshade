// Why: WGSL's `derivative_uniformity` rule (wgsl.txt:17477-17482) and Tint, measured on Chromium 141 and 153,
// set every threshold below: a derivative is refused only in definitely non-uniform flow,
// a barrier unless the flow is definitely uniform.

import type { ModuleDecl } from '../ir/nodes.js';
import { stageOf } from '../ir/nodes.js';
import type {
  NonUniformSource,
  UniformityViolation,
  Known,
  UniformitySource,
} from './uniformity/types.js';
import { joinArgument } from './uniformity/choice.js';
import { joinKnown, sameArgs } from './uniformity/lattice.js';
import { returnDependencies } from './uniformity/summary.js';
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

  let startAt = new Map<string, Known>(m.funcs.map((f) => [f.name, entrySeed(f.name)]));
  let startArgs = new Map<string, readonly Known[]>();
  for (let round = 0; round <= m.funcs.length + 1; round++) {
    const next = new Map<string, Known>();
    const nextArgs = new Map<string, readonly Known[]>();
    const record = (callee: string, at: Known, args: readonly Known[]): void => {
      if (!byName.has(callee) || isEntry(callee)) return;
      const prior = next.get(callee);
      next.set(
        callee,
        prior === undefined
          ? at
          : { ...joinKnown(prior, at), unproven: prior.unproven ?? at.unproven },
      );
      const priorArgs = nextArgs.get(callee);
      nextArgs.set(
        callee,
        priorArgs === undefined
          ? args
          : args.map((a, i) => {
              const p = priorArgs[i];
              return p === undefined ? a : joinArgument(p, a);
            }),
      );
    };
    for (const f of m.funcs) {
      walkFunction(
        m,
        f,
        startAt.get(f.name),
        seedArgs(f.name, startArgs.get(f.name) ?? []),
        retDeps,
        branches,
        source,
        [],
        record,
      );
    }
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
