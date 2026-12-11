import type { FuncDecl, ModuleDecl } from '../ir/nodes.js';
import { stageOf } from '../ir/nodes.js';
import { emitGlslEntries, type GlslEntryRun } from '../backends/glsl.js';
import type { GlslEntryNames } from '../backends/glsl/entry-names.js';
import type { EmitOptions } from '../emit.js';
import { inheritSpellings } from '../spelling-plan.js';
import { calleesOf, closureOf, reachOf } from './reach.js';

export interface GlslSources {
  readonly shipped: string | Error;
  readonly text: string | Error;
  readonly names?: GlslEntryNames;
}

export interface GlslOfModule {
  readonly glsl?: { vertex: string; fragment: string };
  readonly entries: ReadonlyMap<string, GlslSources>;
}

type RenderJob = { readonly stage: 'vertex' | 'fragment'; readonly f: FuncDecl };

function prunedTo(m: ModuleDecl, closure: ReadonlySet<string>): ModuleDecl {
  const reach = reachOf(m);
  const reached = new Set([...closure].flatMap((g) => [...reach(g).touched]));
  return inheritSpellings(
    {
      ...m,
      funcs: m.funcs.filter((g) => closure.has(g.name)),
      bindings: m.bindings.filter((b) => reached.has(b.name)),
      vars: (m.vars ?? []).filter((v) => v.space !== 'workgroup'),
    },
    m,
  );
}

function sourcesAt(run: GlslEntryRun, i: number): GlslSources {
  const shipped = run.programs[i]!;
  const names = run.names[i];
  return {
    shipped,
    text: run.texts[i]!,
    ...(names !== undefined && typeof shipped === 'string' ? { names } : {}),
  };
}

export function ownGlsl(
  m: ModuleDecl,
  f: FuncDecl,
  stage: 'vertex' | 'fragment',
  closure: ReadonlySet<string>,
  emit: EmitOptions | undefined,
): GlslSources {
  return sourcesAt(emitGlslEntries(prunedTo(m, closure), [{ stage, name: f.name }], emit), 0);
}

function renderJobsOf(m: ModuleDecl): readonly RenderJob[] {
  return m.funcs.flatMap((f) => {
    const stage = stageOf(f);
    return stage === 'vertex' || stage === 'fragment' ? [{ stage, f }] : [];
  });
}

export function glslSourcesOf(
  m: ModuleDecl,
  emit: EmitOptions | undefined,
  pair: boolean,
): GlslOfModule {
  const jobs = renderJobsOf(m);
  const list = [
    ...jobs.map((j) => ({ stage: j.stage, name: j.f.name })),
    ...(pair ? [{ stage: 'vertex' as const }, { stage: 'fragment' as const }] : []),
  ];
  if (list.length === 0) return { entries: new Map() };
  const whole = emitGlslEntries(m, list, emit);
  const v = whole.programs[jobs.length];
  const f = whole.programs[jobs.length + 1];
  const glsl =
    pair && typeof v === 'string' && typeof f === 'string'
      ? { glsl: { vertex: v, fragment: f } }
      : {};
  const entries = new Map<string, GlslSources>();
  if (whole.lowered) {
    jobs.forEach((j, i) => entries.set(j.f.name, sourcesAt(whole, i)));
    return { ...glsl, entries };
  }
  if (jobs.length === 0) return { ...glsl, entries };
  const declared = new Set(m.funcs.map((g) => g.name));
  const callees = new Map(m.funcs.map((g) => [g.name, calleesOf(g, declared)]));
  const closures = jobs.map((j) => closureOf(j.f.name, callees));
  const together = emitGlslEntries(
    prunedTo(m, new Set(closures.flatMap((c) => [...c]))),
    list.slice(0, jobs.length),
    emit,
  );
  jobs.forEach((j, i) =>
    entries.set(
      j.f.name,
      together.lowered ? sourcesAt(together, i) : ownGlsl(m, j.f, j.stage, closures[i]!, emit),
    ),
  );
  return { ...glsl, entries };
}

export function glslNamesOf(sources: GlslOfModule): ReadonlyMap<string, GlslEntryNames> {
  return new Map(
    [...sources.entries].flatMap(([name, s]) => (s.names !== undefined ? [[name, s.names]] : [])),
  );
}
