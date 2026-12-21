import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'bun:test';
import { CORPUS_FILES } from '../../examples/_example-file.js';
import { compile } from '../compiler/ts/compile.js';
import { createTypeshadeLanguageService } from '../language-service/service.js';
import { bothHalves } from './both-halves.js';
import { MUTATION_KINDS, mutate, type Mutation, type MutationKind } from './source-mutation.js';
import {
  BACKEND_WARNING_CODE,
  KNOWN_DIVERGENCES,
  UNMUTATED_BACKEND_WARNINGS,
} from './source-mutation-known.js';

const EXAMPLES = fileURLToPath(new URL('../../examples/', import.meta.url));
const FILE_NAME = 'a.shade.ts';
const MAX_SEED_BYTES = 1500;
const SEEDS_PER_SOURCE = 3;
const INLINE_SEEDS = 30;
const MIN_PER_KIND = 5;
const REFUSED_KINDS: readonly MutationKind[] = [
  'type-swap',
  'arg-drop',
  'arg-duplicate',
  'literal-boundary',
  'stage-drop',
  'stage-swap',
];
const ACCEPTED_KINDS: readonly MutationKind[] = [
  'arg-drop',
  'operator-swap',
  'literal-boundary',
  'stage-drop',
  'stage-swap',
];

const INLINE_SOURCES: Readonly<Record<string, string>> = {
  'inline:triangle': `"use typeshade";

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
`,
  'inline:scale': `"use typeshade";

function scale(v: vec3, k: f32): vec3 {
  return v * k + vec3(0, 0, 1);
}

@fragment
export function fs(): vec4 {
  const c: vec3 = scale(vec3(1, 2, 3), 0.25);
  return vec4(c, 1);
}
`,
  'inline:counter': `"use typeshade";

declare const out: storage<array<u32>, "read_write">;

@compute([64, 1, 1])
export function cs(gid: builtin<"global_invocation_id">): void {
  const i: u32 = gid.x;
  out[i] = i * 2 + 1;
}
`,
};

const isInline = (id: string): boolean => id in INLINE_SOURCES;

function exampleSourceIds(): string[] {
  return CORPUS_FILES.filter((file) => {
    const text = readFileSync(join(EXAMPLES, file), 'utf8');
    return !/^import /m.test(text) && text.length <= MAX_SEED_BYTES;
  }).sort();
}

function seedSource(id: string): string {
  return isInline(id) ? INLINE_SOURCES[id]! : readFileSync(join(EXAMPLES, id), 'utf8');
}

interface Case {
  readonly id: string;
  readonly seed: number;
  readonly mutant: Mutation;
}

function casesOf(id: string, seeds: readonly number[]): Case[] {
  const source = seedSource(id);
  return seeds.flatMap((seed) => {
    const mutant = mutate(source, seed);
    return mutant === undefined ? [] : [{ id, seed, mutant }];
  });
}

const range = (count: number): number[] => Array.from({ length: count }, (_, i) => i + 1);

const CORPUS: readonly Case[] = [
  ...exampleSourceIds().flatMap((id) => casesOf(id, range(SEEDS_PER_SOURCE))),
  ...Object.keys(INLINE_SOURCES).flatMap((id) => casesOf(id, range(INLINE_SEEDS))),
];

const service = createTypeshadeLanguageService();
let version = 0;

interface Reading {
  readonly compilerErrors: readonly string[];
  readonly compilerWarnings: readonly string[];
  readonly editorErrors: readonly string[];
  readonly editorAll: readonly string[];
  readonly editorTypeshadeErrors: readonly string[];
  readonly editorTypeshadeWarnings: readonly string[];
  readonly backendWarnings: number;
  readonly result: ReturnType<typeof compile>;
}

function line(d: { source: string; code: string | number; message: string }): string {
  return `${d.source} ${String(d.code)}: ${d.message}`;
}

function read(source: string): Reading {
  const result = compile(source, { fileName: FILE_NAME });
  const compilerLines = (category: string, skipped?: string): string[] =>
    result.diagnostics
      .filter((d) => d.category === category && d.code !== skipped)
      .map((d) => `typeshade ${d.code}: ${d.message}`)
      .sort();
  service.openDocument(FILE_NAME, source, ++version);
  const editor = service.getDiagnostics(FILE_NAME);
  const editorLines = (severity: string, from?: string): string[] =>
    editor
      .filter((d) => d.severity === severity && (from === undefined || d.source === from))
      .map(line)
      .sort();
  return {
    compilerErrors: compilerLines('error'),
    compilerWarnings: compilerLines('warning', BACKEND_WARNING_CODE),
    editorErrors: editorLines('error'),
    editorAll: editor.map(line).sort(),
    editorTypeshadeErrors: editorLines('error', 'typeshade'),
    editorTypeshadeWarnings: editorLines('warning', 'typeshade'),
    backendWarnings: result.diagnostics.filter((d) => d.code === BACKEND_WARNING_CODE).length,
    result,
  };
}

function disagreement(reading: Reading): string | undefined {
  const problems: string[] = [];
  if (reading.compilerErrors.join('\n') !== reading.editorTypeshadeErrors.join('\n')) {
    problems.push('the error lines of compile() and the typeshade errors of the editor differ');
  }
  if (reading.compilerWarnings.join('\n') !== reading.editorTypeshadeWarnings.join('\n')) {
    problems.push('the warning lines of compile() and the typeshade warnings of the editor differ');
  }
  if (reading.compilerErrors.length > 0 !== reading.editorErrors.length > 0) {
    problems.push('one half reports an error and the other reports none');
  }
  return problems.length === 0 ? undefined : problems.join('; ');
}

function describeCase(c: Case, reading: Reading, problem: string): string {
  const show = (lines: readonly string[]): string =>
    lines.length === 0 ? '    (nothing)' : lines.map((l) => `    ${l}`).join('\n');
  return [
    `${c.id} seed ${c.seed}: ${c.mutant.description}`,
    `  before: ${c.mutant.before}`,
    `  after:  ${c.mutant.after}`,
    `  ${problem}`,
    `  compile() errors:\n${show(reading.compilerErrors)}`,
    `  editor errors:\n${show(reading.editorErrors)}`,
  ].join('\n');
}

const knownKey = (id: string, seed: number): string => `${id}#${seed}`;
const KNOWN = new Set(KNOWN_DIVERGENCES.map((k) => knownKey(k.source, k.seed)));
let memo: Map<Case, Reading> | undefined;

function allReadings(): Map<Case, Reading> {
  memo ??= new Map(CORPUS.map((c) => [c, read(c.mutant.source)]));
  return memo;
}

describe('instrument check', () => {
  it('the corpus holds accepted and refused mutants', () => {
    const readings = [...allReadings().values()];
    const refused = readings.filter((r) => r.compilerErrors.length > 0).length;
    const accepted = readings.length - refused;
    expect(refused).toBeGreaterThanOrEqual(30);
    expect(accepted).toBeGreaterThanOrEqual(30);
  });

  it('every kind of mutation occurs often', () => {
    const counts = new Map<MutationKind, number>();
    for (const c of CORPUS) counts.set(c.mutant.kind, (counts.get(c.mutant.kind) ?? 0) + 1);
    for (const kind of MUTATION_KINDS) {
      expect(counts.get(kind) ?? 0, kind).toBeGreaterThanOrEqual(MIN_PER_KIND);
    }
  });

  it('the corpus shows each outcome of the kinds that have it', () => {
    const outcomes = new Map<MutationKind, Set<boolean>>();
    for (const [c, r] of allReadings()) {
      const set = outcomes.get(c.mutant.kind) ?? new Set<boolean>();
      set.add(r.compilerErrors.length > 0);
      outcomes.set(c.mutant.kind, set);
    }
    const kindsWith = (refused: boolean): MutationKind[] =>
      MUTATION_KINDS.filter((kind) => outcomes.get(kind)?.has(refused));
    expect<unknown>(kindsWith(true)).toEqual(REFUSED_KINDS);
    expect<unknown>(kindsWith(false)).toEqual(ACCEPTED_KINDS);
  });

  it('every seed source is valid for the compiler, and the inline ones for the editor too', () => {
    const invalid = [...exampleSourceIds(), ...Object.keys(INLINE_SOURCES)].filter((id) => {
      const text = seedSource(id);
      const compiled = compile(text, { fileName: FILE_NAME });
      return compiled.diagnostics.some((d) => d.category === 'error');
    });
    expect(invalid).toEqual([]);
    for (const id of Object.keys(INLINE_SOURCES))
      expect(read(seedSource(id)).editorErrors, id).toEqual([]);
  });
});

describe('a mutant is read without a throw', () => {
  it('compile() and the editor each return a reading, and a refusal carries a TS8xxx code', () => {
    for (const [c, r] of allReadings()) {
      const codes = r.result.diagnostics
        .filter((d) => d.category === 'error')
        .map((d) => d.code ?? '');
      expect(
        codes.every((code) => /^TS8\d{3}$/.test(code)),
        `${c.id} seed ${c.seed}: ${codes.join(', ')}`,
      ).toBe(true);
    }
  });
});

describe('the halves agree on a mutant', () => {
  it('every mutant outside KNOWN_DIVERGENCES is read alike', () => {
    const failures = [...allReadings()]
      .filter(([c]) => !KNOWN.has(knownKey(c.id, c.seed)))
      .flatMap(([c, r]) => {
        const problem = disagreement(r);
        return problem === undefined ? [] : [describeCase(c, r, problem)];
      });
    expect(failures).toEqual([]);
  });

  it('a mutant of KNOWN_DIVERGENCES is reproducible and still diverges', () => {
    for (const known of KNOWN_DIVERGENCES) {
      const mutant = mutate(seedSource(known.source), known.seed);
      expect(mutant, knownKey(known.source, known.seed)).toBeDefined();
      expect(mutant!.kind).toBe(known.kind);
      const reading = read(mutant!.source);
      const c: Case = { id: known.source, seed: known.seed, mutant: mutant! };
      expect(
        disagreement(reading),
        `${describeCase(c, reading, 'agrees now')}\n  ${known.compiler}\n  ${known.editor}`,
      ).toBeDefined();
    }
  });

  it('a shared service reads a mutant as a fresh one does', () => {
    for (const c of CORPUS.filter((_, i) => i % 40 === 0)) {
      const fresh = bothHalves(c.mutant.source, { fileName: FILE_NAME });
      const shared = allReadings().get(c)!;
      expect(shared.compilerErrors).toEqual([...fresh.compiler].sort());
      expect(shared.editorAll).toEqual([...fresh.editor].sort());
    }
  });
});

describe('the editor does not run the backends', () => {
  it('a valid seed that GLSL refuses has a backend warning in compile() and none in the editor', () => {
    for (const id of UNMUTATED_BACKEND_WARNINGS) {
      const reading = read(seedSource(id));
      expect(reading.backendWarnings, id).toBeGreaterThan(0);
      expect(
        reading.editorAll.filter((l) => l.includes(BACKEND_WARNING_CODE)),
        id,
      ).toEqual([]);
    }
  });
});

describe('an accepted mutant emits', () => {
  it('has WGSL, and has GLSL when it has a render entry', () => {
    for (const [c, r] of allReadings()) {
      if (r.compilerErrors.length > 0) continue;
      const label = `${c.id} seed ${c.seed}: ${c.mutant.description}`;
      expect(r.result.wgsl, label).toBeTypeOf('string');
      const renders = r.result.module.funcs.some(
        (f) => f.stage === 'vertex' || f.stage === 'fragment',
      );
      const glslRefused = r.backendWarnings > 0;
      expect(!renders || r.result.glsl !== undefined || glslRefused, label).toBe(true);
    }
  });
});
