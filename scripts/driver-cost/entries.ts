import { jobKey } from './dedupe.js';
import type { Corpus, Entry, Job, Outcome, Program, Stage } from './types.js';

export function computeEntries(wgsl: string): string[] {
  return [...wgsl.matchAll(/@compute\b[^{;]*?\bfn\s+(\w+)/g)].map((m) => m[1]!);
}

export interface Slot {
  readonly id: string;
  readonly source: string;
  readonly stage: Stage;
  readonly job?: Job;
  readonly error?: string;
}

export function programSlots(program: Program, variant: string): Slot[] {
  const emit = program.emits[variant]!;
  const base = program.emits['default']!;
  const known = 'error' in base ? undefined : base;
  const text = 'error' in emit ? undefined : emit;
  const error = 'error' in emit ? emit.error : undefined;
  const { id, source, render } = program;
  const slots: Slot[] = computeEntries(known?.wgsl ?? '').map((entry) => ({
    id: `${id}:${entry}`,
    source,
    stage: 'compute',
    ...(text === undefined
      ? { error: error! }
      : { job: { kind: 'compute', wgsl: text.wgsl, entry } }),
  }));
  if (render !== undefined) {
    const job: Job | undefined =
      text === undefined
        ? undefined
        : { kind: 'render', wgsl: text.renderWgsl ?? text.wgsl, ...render };
    for (const [stage, entry] of [
      ['vertex', render.vertexEntry],
      ['fragment', render.fragmentEntry],
    ] as const)
      slots.push({
        id: `${id}:${entry}`,
        source,
        stage,
        ...(job === undefined ? { error: error! } : { job }),
      });
  }
  if (known === undefined && slots.length === 0)
    slots.push({ id, source, stage: 'compute', error: error! });
  return slots;
}

export function corpusSlots(corpus: Corpus, variant: string): Slot[] {
  return corpus.programs.flatMap((p) => programSlots(p, variant));
}

export function entriesOf(slots: readonly Slot[], outcomes: ReadonlyMap<string, Outcome>): Entry[] {
  return slots.map(({ id, source, stage, job, error }) => {
    if (job === undefined) return { id, source, error: error! };
    const outcome = outcomes.get(jobKey(job))!;
    if ('error' in outcome) return { id, source, error: outcome.error };
    const stats = outcome.stats[stage];
    return stats === undefined
      ? { id, source, error: `the driver reported no ${stage} executable` }
      : { id, source, stats };
  });
}
