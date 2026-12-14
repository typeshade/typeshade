import { compactText } from '../src/compiler/ts/compact-shader-text.js';

interface CompactableJob {
  readonly id: string;
  readonly wgsl: string;
  readonly glsl: { readonly vertex: string; readonly fragment: string } | null;
  readonly pipelineWgsl?: string;
}

const JUDGED_APART = [
  'sweep',
  'refused',
  'refusedGlsl',
  'refusedConst',
  'refusedBind',
  'refusedEntryIo',
  'reserved',
  'probe',
  'mutant',
] as const;

export function compactJobs<J extends CompactableJob>(jobs: readonly J[], cut: string): J[] {
  return jobs
    .filter(
      (job) =>
        job.id !== cut &&
        JUDGED_APART.every((key) => (job as Record<string, unknown>)[key] === undefined),
    )
    .map((job) => ({
      ...job,
      id: `${job.id}.compact`,
      wgsl: compactText(job.wgsl),
      glsl:
        job.glsl === null
          ? null
          : { vertex: compactText(job.glsl.vertex), fragment: compactText(job.glsl.fragment) },
      ...(job.pipelineWgsl !== undefined ? { pipelineWgsl: compactText(job.pipelineWgsl) } : {}),
    }));
}
