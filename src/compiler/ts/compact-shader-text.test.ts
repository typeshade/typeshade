// Verifies: Rule 11.10, Rule 11.20.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { compactText } from './compact-shader-text.js';
import { hostFace } from './host-face.js';

const ROOT = join(import.meta.dirname, '..', '..', '..');

const SOURCE = `"use typeshade";
declare const ys: storage<array<f32>, "read_write">;
export function scale(out: array<f32>, xs: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = xs[i] * 2.; }
}
@compute([1]) export function note(gid: builtin<"global_invocation_id">) { console.log("n", gid.x); ys[0] = 1.; }
@fragment export function paint(): vec4 { return vec4(1., 0., 0., 1.); }
`;

const GL_MODULE = './face.gl.js';

const LOOKS_LIKE_SHADER = /^#version|\bfn\s+\w+\s*[(<]|\bvoid\s+main\s*\(/;

const literalsOf = (text: string): string[] =>
  [...text.matchAll(/"(?:[^"\\\n]|\\.)*"/g)].flatMap((m) => {
    try {
      const value: unknown = JSON.parse(m[0]);
      return typeof value === 'string' && LOOKS_LIKE_SHADER.test(value) ? [value] : [];
    } catch {
      return [];
    }
  });

function textsOf(
  source: string,
  fileName: string,
  options: { compact?: boolean; ir?: boolean; console?: 'gpu' },
): string[] {
  const face = hostFace(source, {
    fileName,
    glModule: GL_MODULE,
    readDocument: (f) => {
      try {
        return readFileSync(f, 'utf8');
      } catch {
        return undefined;
      }
    },
    ...options,
  });
  expect(face.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  return [...literalsOf(face.code ?? ''), ...literalsOf(face.gl ?? '')];
}

function shadeFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && e.name.endsWith('.shade.ts'))
    .map((e) => join(e.parentPath, e.name));
}

const holdsNoComment = (text: string): boolean => !/\/\/|\/\*/.test(text);

describe('compact: every shader text of the generated module (change 0187, item 6)', () => {
  it('reads the source in both halves', () => {
    bothTake(SOURCE);
  });

  it('finds shader text in the fields of a kernel, a compute entry and a fragment entry', () => {
    const readable = textsOf(SOURCE, 'a.shade.ts', { console: 'gpu' });
    expect(readable.some((t) => t.startsWith('#version'))).toBe(true);
    expect(readable.some((t) => t.includes('@compute'))).toBe(true);
    expect(readable.length).toBeGreaterThanOrEqual(4);
  });

  const files = [
    ...shadeFiles(join(ROOT, 'examples')),
    ...shadeFiles(join(ROOT, 'src/algorithms')),
    ...shadeFiles(join(ROOT, 'src/random')),
  ];

  const programs = [
    ['inline.shade.ts', SOURCE],
    ...files.map((f) => [f, readFileSync(f, 'utf8')] as const),
  ] as const;

  it('has a corpus worth gating', () => {
    expect(files.length).toBeGreaterThan(50);
  });

  for (const [file, source] of programs) {
    it(`${relative(ROOT, file)}: no shader text stays readable, and each equals its compaction`, () => {
      const readable = textsOf(source, file, {});
      const compact = textsOf(source, file, { compact: true });
      expect(compact).toEqual(readable.map(compactText));
      for (const text of compact) {
        expect(holdsNoComment(text)).toBe(true);
        const lines = text.split('\n');
        expect(lines.pop()).toBe('');
        for (const line of lines) expect(line !== '' && line === line.trim()).toBe(true);
      }
    });
  }

  it('records the console variant of a recorded build compacted too', () => {
    const readable = textsOf(SOURCE, 'a.shade.ts', { console: 'gpu' });
    const compact = textsOf(SOURCE, 'a.shade.ts', { console: 'gpu', compact: true });
    expect(readable.some((t) => t.includes('_console'))).toBe(true);
    expect(compact).toEqual(readable.map(compactText));
  });
});

describe('compact: when it applies (change 0187, items 4 and 7)', () => {
  it('writes readable text when compact is absent or false', () => {
    const absent = hostFace(SOURCE, { fileName: 'a.shade.ts' }).code;
    expect(hostFace(SOURCE, { fileName: 'a.shade.ts', compact: false }).code).toBe(absent);
    expect(literalsOf(absent!).every((t) => t.includes('\n'))).toBe(true);
  });

  it('has no effect with ir: true (Rule 11.10)', () => {
    const plain = hostFace(SOURCE, { fileName: 'a.shade.ts', ir: true }).code;
    expect(hostFace(SOURCE, { fileName: 'a.shade.ts', ir: true, compact: true }).code).toBe(plain);
  });

  it('keeps the name that a host looks up in the compacted text', () => {
    const face = hostFace(SOURCE, { fileName: 'a.shade.ts', compact: true, glModule: GL_MODULE });
    const manifest = JSON.parse(/^export default (\{.*\});$/m.exec(face.code!)![1]!) as {
      wgsl: string;
      entries: { emitted: string }[];
      bindings: { name: string }[];
    };
    for (const e of manifest.entries) expect(manifest.wgsl).toContain(e.emitted);
    for (const b of manifest.bindings) expect(manifest.wgsl).toContain(b.name);
    expect(holdsNoComment(manifest.wgsl)).toBe(true);
    expect(manifest.wgsl.includes('\n')).toBe(true);
  });
});
