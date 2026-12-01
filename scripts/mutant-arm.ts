// The compile gate's mutant arm (Rule 13.3). `src/testing/source-mutation-differential.test.ts`
// compares `compile()` with the language service on mutants of the examples. Both share one front
// end, so a mutant that both accept and Tint refuses is invisible there. This arm gives every mutant
// that `compile()` accepts to Tint, and its GLSL to WebGL2 when it has both render stages.
//
// A refusal is a finding: it is listed in `scripts/mutant-arm-known.ts` until its cause is fixed.
// The arm fails on an unlisted refusal, on a listed entry that stopped failing (it is stale), on a
// corpus that shrank, and on a kind of mutation that should reach Tint and no longer does.
//
// WHY IT CANNOT BE VACUOUSLY GREEN (AGENTS.md#gate-discipline): the planted fault is the WGSL that
// #1786 emitted, `override WG: f32 = 1e+40;`. It goes through the same page. Tint must refuse it,
// and the judge must count it as a failure when it is not listed.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CORPUS_FILES } from '../examples/_example-file.js';
import { compile } from '../src/compiler/ts/compile.js';
import {
  MUTATION_KINDS,
  mutate,
  mutationKindsOf,
  type MutationKind,
} from '../src/testing/source-mutation.js';
import { KNOWN_REFUSALS, type KnownRefusal } from './mutant-arm-known.js';

export interface MutantInfo {
  readonly source: string;
  readonly seed: number;
  readonly kind: MutationKind;
  readonly description: string;
  readonly before: string;
  readonly after: string;
  /** Set for the planted fault, which is no member of the corpus. */
  readonly planted: boolean;
}

/** A job of the compile gate: the structural part of `Job` in `scripts/compile-gate.ts`. */
export interface MutantJob {
  readonly id: string;
  readonly wgsl: string;
  readonly glsl: { readonly vertex: string; readonly fragment: string } | null;
  readonly pipeline: null;
  readonly pipelineSkip: string;
  readonly mutant: MutantInfo;
}

export interface MutantVerdict {
  readonly id: string;
  readonly wgslErrors: readonly string[];
  readonly glslErrors: readonly string[] | null;
}

export interface MutantSource {
  readonly id: string;
  readonly text: string;
}

export interface MutantCorpus {
  readonly sources: number;
  readonly mutants: number;
  readonly buildMs: number;
  /** The mutants `compile()` accepted, then the planted fault. */
  readonly jobs: readonly MutantJob[];
  /** The mutants for which `compile()` threw: a failure, with the same identification. */
  readonly threw: readonly { readonly info: MutantInfo; readonly error: string }[];
}

/** Seeds `1..N` of each kind. The corpus costs about 20 ms of `compile()` and 24 ms of page time
 *  per accepted mutant, and the arm may add at most about 60 s to the gate. A finding of any kind
 *  has been a `literal-boundary` one, so that kind has the most seeds. */
export const SEED_COUNTS: Readonly<Record<MutationKind, number>> = {
  'type-swap': 2,
  'arg-drop': 2,
  'arg-duplicate': 1,
  'operator-swap': 2,
  'literal-boundary': 6,
  'stage-drop': 1,
  'stage-swap': 1,
};

/** The least accepted mutants of each kind that must reach Tint. A kind that is absent is not
 *  required: `arg-duplicate` mutants are refused by `compile()` today, and `type-swap` mutants
 *  are accepted too rarely to hold a floor. */
export const KIND_FLOORS: Readonly<Partial<Record<MutationKind, number>>> = {
  'arg-drop': 70,
  'operator-swap': 130,
  'literal-boundary': 190,
};

/** The least accepted mutants of the whole corpus. */
export const ACCEPTED_FLOOR = 400;

export const PLANTED_ID = 'mutant:planted#override WG: f32 = 1e+40';
const PLANTED_WGSL = 'override WG: f32 = 1e+40;\n@compute @workgroup_size(WG)\nfn main() {}\n';
const PLANTED_MESSAGE = "cannot be represented as 'f32'";

const EXAMPLES = fileURLToPath(new URL('../examples/', import.meta.url));

export function mutantId(info: Pick<MutantInfo, 'source' | 'seed' | 'kind'>): string {
  return `mutant:${info.source}#${info.kind}#${String(info.seed)}`;
}

function plantedJob(): MutantJob {
  return {
    id: PLANTED_ID,
    wgsl: PLANTED_WGSL,
    glsl: null,
    pipeline: null,
    pipelineSkip: 'a mutant is compiled only',
    mutant: {
      source: '(planted)',
      seed: 0,
      kind: 'literal-boundary',
      description: 'the WGSL that #1786 emitted for a workgroup size of 1e40',
      before: '@compute([1e40, 1, 1])',
      after: '@workgroup_size(WG) with override WG: f32 = 1e+40',
      planted: true,
    },
  };
}

function hasBothStages(result: ReturnType<typeof compile>): boolean {
  return ['vertex', 'fragment'].every((stage) =>
    result.module.funcs.some((f) => f.stage === stage),
  );
}

/** The seeds of one kind of one source: `1..N`, and the seeds `known` lists. */
function seedsOf(
  source: string,
  kind: MutationKind,
  counts: Readonly<Record<MutationKind, number>>,
  known: readonly KnownRefusal[],
): number[] {
  const seeds = new Set<number>();
  for (let seed = 1; seed <= counts[kind]; seed++) seeds.add(seed);
  for (const k of known) if (k.source === source && k.kind === kind) seeds.add(k.seed);
  return [...seeds].sort((a, b) => a - b);
}

/** Each mutant of each kind of each source that `compile()` accepts, as a job. A mutant whose
 *  text equals an earlier one of its file is dropped, except the ones `known` lists. */
export function buildCorpus(
  sources: readonly MutantSource[],
  counts: Readonly<Record<MutationKind, number>> = SEED_COUNTS,
  known: readonly KnownRefusal[] = KNOWN_REFUSALS,
): MutantCorpus {
  const started = Date.now();
  const jobs: MutantJob[] = [];
  const threw: { info: MutantInfo; error: string }[] = [];
  let mutants = 0;
  for (const { id, text } of sources) {
    const seen = new Set<string>();
    for (const kind of mutationKindsOf(text)) {
      for (const seed of seedsOf(id, kind, counts, known)) {
        const mutation = mutate(text, seed, kind);
        if (mutation === undefined) continue;
        const listed = known.some((k) => k.source === id && k.kind === kind && k.seed === seed);
        if (seen.has(mutation.source) && !listed) continue;
        seen.add(mutation.source);
        mutants += 1;
        const info: MutantInfo = {
          source: id,
          seed,
          kind,
          description: mutation.description,
          before: mutation.before.trim(),
          after: mutation.after.trim(),
          planted: false,
        };
        let result: ReturnType<typeof compile>;
        try {
          result = compile(mutation.source, { fileName: 'a.shade.ts' });
        } catch (error) {
          threw.push({ info, error: error instanceof Error ? error.message : String(error) });
          continue;
        }
        if (result.diagnostics.some((d) => d.category === 'error') || result.wgsl === undefined)
          continue;
        jobs.push({
          id: mutantId(info),
          wgsl: result.wgsl,
          glsl:
            result.glsl !== undefined && hasBothStages(result)
              ? { vertex: result.glsl.vertex, fragment: result.glsl.fragment }
              : null,
          pipeline: null,
          pipelineSkip: 'a mutant is compiled only',
          mutant: info,
        });
      }
    }
  }
  return {
    sources: sources.length,
    mutants,
    buildMs: Date.now() - started,
    jobs: [...jobs, plantedJob()],
    threw,
  };
}

let memo: MutantCorpus | undefined;

/** The corpus of the examples: the `.shade.ts` files of `CORPUS_FILES` without an `import`. Built
 *  once, since `jobs()` of the gate runs more than once. */
export function mutantCorpus(): MutantCorpus {
  if (memo !== undefined) return memo;
  const sources = CORPUS_FILES.map((id) => ({
    id,
    text: readFileSync(`${EXAMPLES}${id}`, 'utf8'),
  }))
    .filter((s) => !/^import /m.test(s.text))
    .sort((a, b) => a.id.localeCompare(b.id));
  memo = buildCorpus(sources);
  return memo;
}

export function mutantJobs(): MutantJob[] {
  return [...mutantCorpus().jobs];
}

function identify(info: MutantInfo): string {
  return `${info.source} seed ${String(info.seed)} [${info.kind}]`;
}

function lineTintPoints(wgsl: string, error: string): string {
  const line = Number(error.split(':')[0]);
  return Number.isInteger(line) ? (wgsl.split('\n')[line - 1] ?? '').trim().slice(0, 200) : '';
}

/** The failure text of one mutant that is refused and not listed. */
function unlisted(job: MutantJob, errors: readonly string[], by: 'tint' | 'webgl2'): string[] {
  const info = job.mutant;
  const lines = [
    `FAIL  ${identify(info)}  ${by === 'tint' ? 'Tint' : 'WebGL2'} refused a mutant that compile() accepts`,
    `        before: ${info.before}`,
    `        after:  ${info.after}`,
  ];
  if (by === 'tint') lines.push(`        emitted: ${lineTintPoints(job.wgsl, errors[0] ?? '')}`);
  for (const e of errors.slice(0, 2))
    lines.push(
      `        ${by === 'tint' ? 'wgsl' : 'glsl'}: ${e.split('\n')[0]!.trim().slice(0, 300)}`,
    );
  return lines;
}

function isMutantOf(entry: KnownRefusal, info: MutantInfo): boolean {
  return entry.source === info.source && entry.seed === info.seed && entry.kind === info.kind;
}

/** The failure text of one mutant: empty when it is accepted, or refused and listed. */
function memberFailures(
  job: MutantJob,
  verdict: MutantVerdict,
  known: readonly KnownRefusal[],
): string[] {
  const listed = (by: KnownRefusal['by']): boolean =>
    known.some((k) => isMutantOf(k, job.mutant) && k.by === by);
  return [
    ...(verdict.wgslErrors.length > 0 && !listed('tint')
      ? unlisted(job, verdict.wgslErrors, 'tint')
      : []),
    ...(verdict.glslErrors !== null && verdict.glslErrors.length > 0 && !listed('webgl2')
      ? unlisted(job, verdict.glslErrors, 'webgl2')
      : []),
  ];
}

/** The failures of the arm: one entry per line to print. Pure, so a test can read it. */
export function mutantFailures(
  corpus: MutantCorpus,
  verdicts: readonly MutantVerdict[],
  known: readonly KnownRefusal[] = KNOWN_REFUSALS,
): string[] {
  const failures: string[] = [];
  const byId = new Map(verdicts.map((v) => [v.id, v] as const));
  const members = corpus.jobs.filter((j) => !j.mutant.planted);
  const planted = corpus.jobs.find((j) => j.mutant.planted);
  const verdictOf = (job: MutantJob): MutantVerdict =>
    byId.get(job.id) ?? { id: job.id, wgslErrors: ['no verdict'], glslErrors: null };

  for (const { info, error } of corpus.threw) {
    if (
      known.some(
        (k) =>
          isMutantOf(k, info) &&
          k.by === 'compile' &&
          error.toLowerCase().includes(k.message.toLowerCase()),
      )
    )
      continue;
    failures.push(
      `FAIL  ${identify(info)}  compile() threw: ${error.slice(0, 300)}`,
      `        before: ${info.before}`,
      `        after:  ${info.after}`,
    );
  }

  if (planted === undefined) failures.push('FAIL instrument: the corpus has no planted fault');
  else {
    const verdict = verdictOf(planted);
    if (!verdict.wgslErrors.some((e) => e.includes(PLANTED_MESSAGE)))
      failures.push(
        `FAIL instrument: Tint ${verdict.wgslErrors.length === 0 ? 'accepted' : `said ${verdict.wgslErrors[0]!}`} for the planted fault, not "${PLANTED_MESSAGE}"`,
      );
    if (memberFailures(planted, verdict, []).length === 0)
      failures.push('FAIL instrument: the judge did not count the planted fault as a failure');
  }

  for (const job of members) failures.push(...memberFailures(job, verdictOf(job), known));

  for (const entry of known) {
    const label = `${entry.source} seed ${String(entry.seed)} [${entry.kind}] by ${entry.by}`;
    const thrown = corpus.threw.find((t) => isMutantOf(entry, t.info));
    const job = members.find((j) => isMutantOf(entry, j.mutant));
    let errors: readonly string[];
    if (entry.by === 'compile') {
      if (thrown === undefined) {
        failures.push(`FAIL  stale entry ${label}: compile() does not throw for it now`);
        continue;
      }
      errors = [thrown.error];
    } else if (job === undefined) {
      failures.push(
        `FAIL  stale entry ${label}: no such mutant is in the corpus, or compile() refuses it now`,
      );
      continue;
    } else {
      const verdict = verdictOf(job);
      errors = entry.by === 'tint' ? verdict.wgslErrors : (verdict.glslErrors ?? []);
    }
    if (errors.length === 0)
      failures.push(
        `FAIL  stale entry ${label}: ${entry.by === 'tint' ? 'Tint' : 'WebGL2'} accepts it now; remove the entry`,
      );
    else if (!errors.some((e) => e.toLowerCase().includes(entry.message.toLowerCase())))
      failures.push(
        `FAIL  stale entry ${label}: the message no longer contains "${entry.message}", it says ${errors[0]!.slice(0, 200)}`,
      );
  }

  if (members.length < ACCEPTED_FLOOR)
    failures.push(
      `FAIL  floor: ${String(members.length)} accepted mutants, fewer than ${String(ACCEPTED_FLOOR)}`,
    );
  for (const [kind, floor] of Object.entries(KIND_FLOORS) as [MutationKind, number][]) {
    const reached = members.filter((j) => j.mutant.kind === kind).length;
    if (reached < floor)
      failures.push(
        `FAIL  floor: ${String(reached)} accepted mutants of kind ${kind} reach Tint, fewer than ${String(floor)}`,
      );
  }
  return failures;
}

/** Print the arm's verdict, and return the number of failures. */
export function mutantVerdicts(
  corpus: MutantCorpus,
  verdicts: readonly MutantVerdict[],
  known: readonly KnownRefusal[] = KNOWN_REFUSALS,
): number {
  const lines = mutantFailures(corpus, verdicts, known);
  for (const line of lines) console.error(line);
  const failures = lines.filter((l) => l.startsWith('FAIL')).length;
  const planted = corpus.jobs.find((j) => j.mutant.planted);
  const members = corpus.jobs.filter((j) => !j.mutant.planted);
  const instrumentFailed = lines.some((l) => l.startsWith('FAIL instrument'));
  if (planted !== undefined && !instrumentFailed)
    console.log(
      'instrument: Tint refused the planted fault (override WG: f32 = 1e+40) and the judge counted it — the mutant arm can fail',
    );
  const kinds = MUTATION_KINDS.map((k) => {
    const n = members.filter((j) => j.mutant.kind === k).length;
    return `${k} ${String(n)}${KIND_FLOORS[k] === undefined ? ' (not required)' : ''}`;
  }).join(', ');
  console.log(`mutant arm accepted by kind: ${kinds}`);
  const toWebGl = members.filter((j) => j.glsl !== null).length;
  console.log(
    `mutant arm: ${String(corpus.mutants)} mutants (${String(corpus.sources)} sources) · accepted ${String(members.length)} · ` +
      `given to Tint ${String(members.length)} · given to WebGL2 ${String(toWebGl)} · ` +
      `known refusals ${String(known.length)} · failures ${String(failures)} · corpus build ${String(corpus.buildMs)} ms`,
  );
  return failures;
}
