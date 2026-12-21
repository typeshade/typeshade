// The judge of the compile gate's mutant arm, without a browser (`scripts/mutant-arm.ts`).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';
import { compile } from '../src/compiler/ts/compile.js';
import { mutate, type MutationKind } from '../src/testing/source-mutation.js';
import {
  ACCEPTED_FLOOR,
  buildCorpus,
  KIND_FLOORS,
  mutantFailures,
  mutantId,
  PLANTED_ID,
  SEED_COUNTS,
  type MutantCorpus,
  type MutantInfo,
  type MutantJob,
  type MutantVerdict,
} from './mutant-arm.js';
import { KNOWN_REFUSALS, type KnownRefusal } from './mutant-arm-known.js';

const PLANTED_ERROR = "1:23 value 1e+40 cannot be represented as 'f32'";
const REFUSAL: KnownRefusal = {
  source: 'a.shade.ts',
  seed: 1,
  kind: 'literal-boundary',
  by: 'tint',
  cause: 'test',
  message: "cannot be represented as 'i32'",
};

function info(kind: MutationKind, seed: number, planted = false): MutantInfo {
  return {
    source: planted ? '(planted)' : 'a.shade.ts',
    seed,
    kind,
    description: 'test',
    before: '@compute([64, 1, 1])',
    after: '@compute([2147483648, 1, 1])',
    planted,
  };
}

function job(kind: MutationKind, seed: number): MutantJob {
  const mutant = info(kind, seed);
  return {
    id: mutantId(mutant),
    wgsl: 'a\n@compute @workgroup_size(2147483648)\nfn main() {}\n',
    glsl: null,
    pipeline: null,
    pipelineSkip: 'a mutant is compiled only',
    mutant,
  };
}

const planted: MutantJob = {
  id: PLANTED_ID,
  wgsl: 'override WG: f32 = 1e+40;\n',
  glsl: null,
  pipeline: null,
  pipelineSkip: 'a mutant is compiled only',
  mutant: info('literal-boundary', 0, true),
};

const REQUIRED = Object.entries(KIND_FLOORS) as [MutationKind, number][];

/** A corpus with the least members the floors ask for, one job per seed of each required kind. */
function corpusAtFloor(extra: readonly MutantJob[] = []): MutantCorpus {
  const jobs: MutantJob[] = [];
  let seed = 100;
  for (const [kind, floor] of REQUIRED)
    for (let i = 0; i < floor; i++) jobs.push(job(kind, (seed += 1)));
  for (let i = jobs.length; i < ACCEPTED_FLOOR; i++) jobs.push(job('type-swap', (seed += 1)));
  return {
    sources: 1,
    mutants: jobs.length,
    buildMs: 0,
    jobs: [...jobs, ...extra, planted],
    threw: [],
  };
}

function accepting(corpus: MutantCorpus): MutantVerdict[] {
  return corpus.jobs.map((j) => ({
    id: j.id,
    wgslErrors: j.mutant.planted ? [PLANTED_ERROR] : [],
    glslErrors: null,
  }));
}

describe('the judge of the mutant arm', () => {
  it('passes a corpus that Tint accepts and a planted fault that Tint refuses', () => {
    const corpus = corpusAtFloor();
    expect(mutantFailures(corpus, accepting(corpus), [])).toEqual([]);
  });

  it('fails an unlisted refusal, with the mutant and the line Tint points at', () => {
    const refused = job('literal-boundary', 1);
    const corpus = corpusAtFloor([refused]);
    const verdicts = accepting(corpus).map((v) =>
      v.id === refused.id
        ? { ...v, wgslErrors: ["2:26 value 2147483648 cannot be represented as 'i32'"] }
        : v,
    );
    const lines = mutantFailures(corpus, verdicts, []);
    expect(lines.join('\n')).toContain('a.shade.ts seed 1 [literal-boundary]');
    expect(lines.join('\n')).toContain('before: @compute([64, 1, 1])');
    expect(lines.join('\n')).toContain('after:  @compute([2147483648, 1, 1])');
    expect(lines.join('\n')).toContain('emitted: @compute @workgroup_size(2147483648)');
    expect(lines.join('\n')).toContain("cannot be represented as 'i32'");
  });

  it('fails a refusal of the GLSL that is not listed', () => {
    const refused = job('literal-boundary', 1);
    const corpus = corpusAtFloor([refused]);
    const verdicts = accepting(corpus).map((v) =>
      v.id === refused.id ? { ...v, glslErrors: ["fragment: ERROR: 0:7: '1' : bad"] } : v,
    );
    expect(mutantFailures(corpus, verdicts, []).join('\n')).toContain('WebGL2 refused');
  });

  it('passes a listed refusal', () => {
    const refused = job('literal-boundary', 1);
    const corpus = corpusAtFloor([refused]);
    const verdicts = accepting(corpus).map((v) =>
      v.id === refused.id
        ? { ...v, wgslErrors: ["2:26 value 2147483648 cannot be represented as 'i32'"] }
        : v,
    );
    expect(mutantFailures(corpus, verdicts, [REFUSAL])).toEqual([]);
  });

  it('fails a listed entry that stopped failing', () => {
    const corpus = corpusAtFloor([job('literal-boundary', 1)]);
    const lines = mutantFailures(corpus, accepting(corpus), [REFUSAL]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('stale entry a.shade.ts seed 1 [literal-boundary] by tint');
    expect(lines[0]).toContain('accepts it now');
  });

  it('fails a listed entry with another message', () => {
    const refused = job('literal-boundary', 1);
    const corpus = corpusAtFloor([refused]);
    const verdicts = accepting(corpus).map((v) =>
      v.id === refused.id ? { ...v, wgslErrors: ['2:26 index -1 out of bounds'] } : v,
    );
    const lines = mutantFailures(corpus, verdicts, [REFUSAL]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('the message no longer contains');
  });

  it('fails a listed entry whose mutant is no longer in the corpus', () => {
    const corpus = corpusAtFloor();
    const lines = mutantFailures(corpus, accepting(corpus), [REFUSAL]);
    expect(lines.join('\n')).toContain('stale entry a.shade.ts seed 1 [literal-boundary]');
  });

  it('fails a compile() that throws, and passes it when it is listed', () => {
    const corpus: MutantCorpus = {
      ...corpusAtFloor(),
      threw: [
        { info: info('literal-boundary', 5), error: 'Array length must be a positive integer' },
      ],
    };
    expect(mutantFailures(corpus, accepting(corpus), []).join('\n')).toContain('compile() threw');
    const listed: KnownRefusal = {
      ...REFUSAL,
      seed: 5,
      by: 'compile',
      message: 'Array length must be',
    };
    expect(mutantFailures(corpus, accepting(corpus), [listed])).toEqual([]);
  });

  it('fails when too few mutants are accepted', () => {
    const corpus = corpusAtFloor();
    const few: MutantCorpus = { ...corpus, jobs: corpus.jobs.slice(-3) };
    expect(mutantFailures(few, accepting(few), []).join('\n')).toContain('floor');
  });

  it('fails when a required kind never reaches Tint', () => {
    const [kind] = REQUIRED[0]!;
    const corpus = corpusAtFloor();
    const without: MutantCorpus = {
      ...corpus,
      jobs: corpus.jobs.filter((j) => j.mutant.kind !== kind),
    };
    expect(mutantFailures(without, accepting(without), []).join('\n')).toContain(
      `of kind ${kind} reach Tint`,
    );
  });

  it('fails when Tint accepts the planted fault', () => {
    const corpus = corpusAtFloor();
    const blind = accepting(corpus).map((v) =>
      v.id === PLANTED_ID ? { ...v, wgslErrors: [] } : v,
    );
    expect(mutantFailures(corpus, blind, []).join('\n')).toContain('FAIL instrument');
  });

  it('fails when the corpus has no planted fault', () => {
    const corpus = {
      ...corpusAtFloor(),
      jobs: corpusAtFloor().jobs.filter((j) => !j.mutant.planted),
    };
    expect(mutantFailures(corpus, accepting(corpus), []).join('\n')).toContain('FAIL instrument');
  });
});

describe('the corpus of the mutant arm', () => {
  const RENDER = `"use typeshade";

interface Clip {
  pos: builtin<"position">;
}

@vertex
export function vs(i: builtin<"vertex_index">): Clip {
  const x: f32 = f32(i) * 0.5 - 0.5;
  return { pos: vec4(x, x * x, 0, 1) };
}

@fragment
export function fs(): vec4 {
  return vec4(1, 0.5, 0, 1);
}
`;
  const COMPUTE = `"use typeshade";

declare const out: storage<array<u32>, "read_write">;

@compute([64, 1, 1])
export function cs(gid: builtin<"global_invocation_id">): void {
  const i: u32 = gid.x;
  out[i] = i * 2 + 1;
}
`;

  it('gives GLSL to a program with both render stages only', () => {
    const corpus = buildCorpus(
      [
        { id: 'render.shade.ts', text: RENDER },
        { id: 'compute.shade.ts', text: COMPUTE },
      ],
      { ...SEED_COUNTS, 'literal-boundary': 3 },
    );
    const members = corpus.jobs.filter((j) => !j.mutant.planted);
    expect(members.length).toBeGreaterThan(0);
    for (const j of members) {
      if (j.mutant.source === 'compute.shade.ts') expect(j.glsl).toBeNull();
      else if (j.mutant.kind === 'stage-drop') expect(j.glsl).toBeNull();
      else if (j.mutant.kind === 'literal-boundary') expect(j.glsl).not.toBeNull();
    }
    expect(members.some((j) => j.glsl !== null)).toBe(true);
    expect(new Set(members.map((j) => j.id)).size).toBe(members.length);
  });

  it('drops a duplicate mutant text of one file', () => {
    const counts = { ...SEED_COUNTS, 'literal-boundary': 40 };
    const corpus = buildCorpus([{ id: 'compute.shade.ts', text: COMPUTE }], counts);
    const texts = corpus.jobs.filter(
      (j) => j.mutant.kind === 'literal-boundary' && !j.mutant.planted,
    );
    expect(texts.length).toBeLessThan(40);
    expect(corpus.mutants).toBeLessThan(40 * 7);
  });
});

describe('KNOWN_REFUSALS', () => {
  const EXAMPLES = fileURLToPath(new URL('../examples/', import.meta.url));

  it.each(
    KNOWN_REFUSALS.map(
      (entry) =>
        [`${entry.source}#${entry.kind}#${String(entry.seed)} by ${entry.by}`, entry] as const,
    ),
  )('reproduces %s', (_name, entry) => {
    const text = readFileSync(`${EXAMPLES}${entry.source}`, 'utf8');
    const mutation = mutate(text, entry.seed, entry.kind);
    expect(mutation?.kind).toBe(entry.kind);
    if (entry.by === 'compile') {
      expect(() => compile(mutation!.source, { fileName: 'a.shade.ts' })).toThrow(
        new RegExp(entry.message, 'i'),
      );
      return;
    }
    const result = compile(mutation!.source, { fileName: 'a.shade.ts' });
    expect(result.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(result.wgsl).toBeDefined();
  });

  it('names a cause for each entry, and each entry once', () => {
    const keys = KNOWN_REFUSALS.map((e) => `${e.source}#${e.kind}#${String(e.seed)}#${e.by}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(KNOWN_REFUSALS.every((e) => e.cause.length > 0)).toBe(true);
  });
});
