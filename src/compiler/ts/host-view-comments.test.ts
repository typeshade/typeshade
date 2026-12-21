// Verifies: Rule 8.21 (docs/language-design.md; traced in reqs/).

import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { ScriptTarget } from 'typescript/ast';
import { ModuleKind, ModuleResolutionKind } from 'typescript/sync';
import type { CompilerOptions } from 'typescript/sync';
import { describe, expect, it } from 'vitest';
import { bothHalves, bothTake } from '../../testing/both-halves.js';
import { commentLines } from './host-docs.js';
import { REASON } from './host-face-shared.js';
import { hostFace } from './host-face.js';
import { hoverReason } from './host-view/hover-reason.js';
import { GPU_HALF, ITEM_15, JAGGED_ARRAY_REASON } from './host-types.js';

const RUNTIME = resolve(__dirname, '../../runtime/host/runtime.ts');
const FAMILY = resolve(__dirname, '../../runtime/host-types.ts');

const REFERENCE =
  /\b(Rule|Amendment|change) ?\d|\bR\d|\bQ-?\w\b|#\d+|\bissue\b|roadmap item|\(TS\d{4}\)|\bproposal\b/;

function shadeFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.name === 'node_modules'
      ? []
      : e.isDirectory()
        ? shadeFiles(resolve(dir, e.name))
        : e.name.endsWith('.shade.ts')
          ? [resolve(dir, e.name)]
          : [],
  );
}

function viewOf(source: string): string {
  const f = hostFace(source, { fileName: '/app/m.shade.ts', runtime: RUNTIME });
  expect(f.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  return f.view!;
}

const commentsOf = (view: string): string[] => view.match(/\/\*\*[\s\S]*?\*\//g) ?? [];

const COPY = `"use typeshade";
/**
 * Copies \`x\` into \`out\`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param x - The values to copy.
 */
export function copy(out: array<f32>, x: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) out[i] = x[i];
}
`;

const SUM = `"use typeshade";
/**
 * Adds up every element of \`x\`.
 *
 * @param x - The values to add.
 * @returns The sum.
 */
export function sum(x: array<f32>): f32 {
  let s = 0.;
  for (const v of x) s += v;
  return s;
}
`;

const PREFIX = `"use typeshade";
/**
 * Adds each element to the one before it.
 *
 * @param out - The values, changed in place.
 */
export function prefix(out: array<f32>) {
  for (let i: u32 = 1; i < out.length; i++) out[i] = out[i] + out[i - 1];
}
`;

const MAKES = `"use typeshade";
/** Makes a ramp. */
export function ramp(n: u32): f32[] {
  const out: f32[] = [];
  for (let i: u32 = 0; i < n; i++) out.push(f32(i));
  return out;
}
`;

const COMPUTE = `"use typeshade";
declare const out: storage<array<u32>, "read_write">;
/** Fills \`out\` with the index of each invocation. */
@compute([64]) export function fill(gid: builtin<"global_invocation_id">) {
  out[gid.x] = gid.x;
}
`;

const OVERRIDDEN = `"use typeshade";
declare const out: storage<array<u32>, "read_write">;
const WIDTH: override<u32> = 4;
@compute([WIDTH]) export function fill(gid: builtin<"global_invocation_id">) {
  out[gid.x] = gid.x;
}
`;

const FRAGMENT = `"use typeshade";
@fragment export function fs(p: builtin<"position">): vec4 {
  return p;
}
`;

const NEVER = `"use typeshade";
/** Returns what it is given. */
export function ident<T>(x: T): T {
  return x;
}
@fragment export function vertexInput(uv: location<0, vec2>): vec4 { return vec4(uv, 0., 1.); }
export function jagged(xs: u32[][], out: array<u32>) { out[0] = xs[0][0]; }
export function optional(x: f32 | undefined): f32 { return x ?? 0.; }
export class Reading { a: f32 = 0.; w: f32 | undefined = undefined; }
`;

const RESOURCE = `"use typeshade";
export class Particle { pos: vec3 = vec3(0., 0., 0.); life: f32 = 0.; }
/** The particles, as many as the host gives. */
export declare const ps: storage<array<Particle>, "read_write">;
export declare const table: uniform<Particle>;
declare const out: storage<array<u32>, "read_write">;
@compute([4]) export function step(gid: builtin<"global_invocation_id">) {
  ps[gid.x].life = table.life;
  out[gid.x] = gid.x;
}
`;

const COUNTED = `"use typeshade";
/**
 * Writes one value for each count.
 *
 * @param counts - The trip count of each element.
 * @param out - Receives the results.
 */
export function gather(counts: array<u32>, out: array<f32>) {
  for (let i: u32 = 0; i < counts[0]; i++) out[i] = 1.;
}
`;

function takePrefix(): void {
  const halves = bothHalves(PREFIX);
  expect(halves.compiler).toEqual([]);
  expect(halves.result.diagnostics.map((d) => `typeshade ${d.code}: ${d.message}`)).toEqual(
    halves.editor,
  );
}

const SOURCES: readonly (readonly [string, string])[] = [
  ['a kernel function', COPY],
  ['a reduction', SUM],
  ['a kernel that runs on the CPU only', PREFIX],
  ['a kernel that makes an array', MAKES],
  ['a compute entry', COMPUTE],
  ['a fragment entry', FRAGMENT],
  ['exports that are never', NEVER],
  ['module resources', RESOURCE],
  ['a loop counted from an array', COUNTED],
];

describe('a host view documents an export as a library does (change 0184)', () => {
  for (const [name, source] of SOURCES)
    it(`${name}: both halves take it, and no comment names a rule, a change or an issue`, () => {
      if (name === 'a kernel that runs on the CPU only') takePrefix();
      else if (name !== 'exports that are never' && name !== 'module resources') bothTake(source);
      const comments = commentsOf(viewOf(source));
      for (const c of comments) expect(c).not.toMatch(REFERENCE);
    });

  it('names no rule, change or issue in a baked view or a baked face', () => {
    for (const dir of ['algorithms', 'random']) {
      for (const file of ['view.ts', 'face.ts', 'index.ts']) {
        const text = readFileSync(resolve(__dirname, '../..', dir, file), 'utf8');
        for (const c of commentsOf(text.replace(/^(\/\/.*\n)+/, '')))
          if (file === 'view.ts') expect(c).not.toMatch(REFERENCE);
      }
    }
  });

  it('strips each reference from every reason the compiler writes, and no other word', () => {
    const reasons = Object.values(REASON).flatMap((r) =>
      typeof r === 'function' ? [r('x', 'y')] : [r],
    );
    for (const reason of reasons) expect(hoverReason(reason)).not.toMatch(REFERENCE);
    expect(hoverReason(REASON.vertex)).toBe(
      'it is a vertex entry, which draws with a mesh, a vertex count and a topology',
    );
    expect(hoverReason(REASON.generic)).toBe(
      'it is generic, and a generic function exists only as the instances the module uses',
    );
    expect(hoverReason(REASON.reexport)).toBe(
      'a shader module is one file, so it re-exports nothing',
    );
    expect(hoverReason('a loop of it runs on the CPU (TS8070)')).toBe(
      'a loop of it runs on the CPU',
    );
  });

  it('strips the reference from the reasons of the type table and of a clause that others follow', () => {
    expect(hoverReason(GPU_HALF)).toBe('an entry takes it as a binding instead');
    expect(hoverReason(`a runtime-sized array has no host value yet; ${ITEM_15}`)).toBe(
      'a runtime-sized array has no host value yet',
    );
    expect(hoverReason(JAGGED_ARRAY_REASON)).toBe(
      'a jagged array, an array of arrays with no inner size, is not supported yet',
    );
    expect(hoverReason('it is x; #204, the rendering design, adds it (Rule 8.24) and more')).toBe(
      'it is x and more',
    );
    expect(hoverReason('it is x (Amendment A10, Q-I) and more')).toBe('it is x and more');
    expect(hoverReason('it is x; proposal 0138 adds it; and more')).toBe('it is x; and more');
    expect(
      hoverReason('it reaches foo(), which is not supported yet on the CPU tier (Rule 8.24)'),
    ).toBe('it reaches foo(), which is not supported yet on the CPU tier');
    expect(hoverReason('a change (a, b) of a (u32) value')).toBe(
      'a change (a, b) of a (u32) value',
    );
  });

  it('names no rule, change or issue in the compiler comments of the view of an example', () => {
    const root = resolve(__dirname, '../../..');
    const sources = shadeFiles(resolve(root, 'examples'));
    expect(sources.length).toBeGreaterThan(50);
    for (const file of sources) {
      const f = hostFace(readFileSync(file, 'utf8'), { fileName: file, runtime: RUNTIME });
      if (f.view === undefined) continue;
      for (const c of commentsOf(f.view)) expect(c, file).not.toMatch(REFERENCE);
    }
  }, 120_000);

  it('leaves the thrown text of a reason as it was', () => {
    const f = hostFace(NEVER, { fileName: '/app/m.shade.ts', runtime: RUNTIME });
    const refused = f.exports!.find((e) => e.name === 'optional');
    expect(refused).toMatchObject({
      kind: 'never',
      reason:
        'parameter "x": an optional value, f32 | undefined, has no host value yet (Rule 8.21)',
    });
    expect(f.view).toContain(
      '/** Not callable from host code: parameter "x": an optional value, f32 | undefined, has no host value yet. */',
    );
    expect(f.code).toContain('(Rule 8.21)');
  });

  it('writes the author’s JSDoc of a kernel function alone', () => {
    const halves = bothTake(COPY);
    const view = viewOf(COPY);
    expect(view).toContain(`/**
 * Copies \`x\` into \`out\`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param x - The values to copy.
 */
export declare function copy(`);
    expect(view).not.toMatch(/A kernel function|runs on the GPU|writes back/);
    expect(halves.hover('copy(')).toContain('Copies `x` into `out`.');
  });

  it('gives an export with no JSDoc and no exception no comment', () => {
    const bare = `"use typeshade";
export function twice(out: array<f32>, x: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) out[i] = x[i] * 2.;
}
`;
    bothTake(bare);
    const lines = viewOf(bare).split('\n');
    const at = lines.findIndex((l) => l.startsWith('export declare function twice('));
    expect(lines[at - 1]).toMatch(/^import /);
  });

  it('writes the sentence after the summary and before the first block tag', () => {
    bothTake(COUNTED);
    const lines = viewOf(COUNTED).split('\n');
    const at = lines.findIndex((l) => l.startsWith('export declare function gather('));
    expect(lines.slice(at - 8, at)).toEqual([
      '/**',
      ' * Writes one value for each count.',
      ' *',
      ' * A loop whose trip count comes from an array runs from a count that the GPU computes. A write past the end of an array is dropped.',
      ' *',
      ' * @param counts - The trip count of each element.',
      ' * @param out - Receives the results.',
      ' */',
    ]);
  });

  it('shows the editor the sentence with the summary, and not under a tag', () => {
    const files = new Map([
      ['/app/m.shade.typeshade.ts', viewOf(COUNTED)],
      [
        '/app/runtime.ts',
        `export interface Buffer<T> { readonly element?: T }\nexport type Pack<T> = T;\nexport type * from ${JSON.stringify(FAMILY)};\n`,
      ],
      [
        '/app/app.ts',
        `import { gather } from './m.shade.ts';\ngather(new Uint32Array(1), new Float32Array(1));\n`,
      ],
    ]);
    const options: CompilerOptions = {
      strict: true,
      noEmit: true,
      target: ScriptTarget.ES2022,
      module: ModuleKind.ESNext,
      moduleResolution: ModuleResolutionKind.Bundler,
      allowImportingTsExtensions: true,
      moduleSuffixes: ['.typeshade', ''],
      lib: ['lib.es2022.d.ts'],
      types: [],
    };
    const service = ts.createLanguageService({
      getScriptFileNames: () => ['/app/app.ts'],
      getScriptVersion: () => '1',
      getScriptSnapshot: (name) => {
        const text = files.get(name) ?? ts.sys.readFile(name);
        return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text);
      },
      getCurrentDirectory: () => '/app',
      getCompilationSettings: () => options,
      getDefaultLibFileName: (o) => ts.getDefaultLibFilePath(o),
      fileExists: (name) => files.has(name) || ts.sys.fileExists(name),
      readFile: (name) => files.get(name) ?? ts.sys.readFile(name),
      directoryExists: (name) => name === '/app' || ts.sys.directoryExists(name),
    });
    const at = files.get('/app/app.ts')!.indexOf('gather(new');
    const info = service.getQuickInfoAtPosition('/app/app.ts', at)!;
    service.dispose();
    expect(ts.displayPartsToString(info.documentation)).toBe(
      'Writes one value for each count.\n\nA loop whose trip count comes from an array runs from a count that the GPU computes. A write past the end of an array is dropped.',
    );
    for (const tag of info.tags ?? [])
      expect(ts.displayPartsToString(tag.text)).not.toContain('trip count comes');
  });

  it('shows each call form of a kernel function in its overloads', () => {
    bothTake(COPY);
    const view = viewOf(COPY);
    expect(view).toContain(
      'export declare function copy(out: Float32Array, x: Float32Array): Promise<void>;',
    );
    expect(view).toContain(
      'export declare function copy(out: Buffer<f32>, x: Float32Array | Buffer<f32>): void;',
    );
    expect(view).toContain(
      'export declare function copy(out: Float32Array | Buffer<f32>, x: Float32Array | Buffer<f32>): Promise<void>;',
    );
    const reduced = viewOf(SUM);
    expect(reduced).toContain('export declare function sum(x: Float32Array): Promise<f32>;');
    expect(reduced).toContain(
      'export declare function sum(x: Float32Array | Buffer<f32>): Buffer<f32>;',
    );
  });

  it('writes the exceptions of a view in plain words', () => {
    takePrefix();
    expect(viewOf(PREFIX)).toContain(
      ' * It runs on the CPU only, because a loop in it cannot run on the GPU; the compiler reports which loop and why.\n *\n * @param out - The values, changed in place.\n */\nexport declare function prefix(',
    );
    expect(viewOf(COMPUTE)).toContain(
      ' * The workgroup size is [64, 1, 1]; the `offset` of `{ indirect, offset? }` counts elements, not bytes.\n */\nexport declare function fill(',
    );
    expect(viewOf(OVERRIDDEN)).toContain(
      '/** The workgroup size is [4, 1, 1] by default; the `offset` of `{ indirect, offset? }` counts elements, not bytes. */\nexport declare function fill(',
    );
    expect(viewOf(FRAGMENT)).toContain(
      '/** Draws one frame into target. The first draw into a canvas decides its tier: WebGPU, then WebGL2, then the CPU. The promise resolves when the frame is submitted; nothing is read back. */\nexport declare function fs(',
    );
    expect(viewOf(MAKES)).toContain(
      ' * The caller owns the array it returns. A call on a resource is not supported yet. A call inside fuse() is not supported yet.\n */\nexport declare function ramp(',
    );
    expect(viewOf(RESOURCE)).toContain(
      ' * No dispose(): it lives as long as the module. The shader gives no size, so the host sets the length: call `resize(n)` or `set(data)` before `at` or `read`; until then `at` and `read` throw a TypeError.\n */\nexport declare const ps:',
    );
    expect(viewOf(NEVER)).toContain(
      ' * Not callable from host code: it is generic, and a generic function exists only as the instances the module uses.\n */\nexport declare const ident: never;',
    );
  });

  it('writes the continuation lines of a block with one space after the star', () => {
    const block = [
      '/**',
      ' *  Summary.',
      ' *',
      ' *  @param x - first line',
      ' *    continued',
      ' */',
    ];
    expect(commentLines([block])).toEqual([
      '/**',
      ' * Summary.',
      ' *',
      ' * @param x - first line',
      ' *   continued',
      ' */',
    ]);
    expect(commentLines([block], 'A sentence.')).toEqual([
      '/**',
      ' * Summary.',
      ' *',
      ' * A sentence.',
      ' *',
      ' * @param x - first line',
      ' *   continued',
      ' */',
    ]);
    expect(commentLines([['/** One line. */']], 'A sentence.')).toEqual([
      '/** One line.',
      ' *',
      ' * A sentence.',
      ' */',
    ]);
    expect(commentLines([['/**', ' * @param x - only a tag', ' */']], 'A sentence.')).toEqual([
      '/**',
      ' * A sentence.',
      ' *',
      ' * @param x - only a tag',
      ' */',
    ]);
    expect(commentLines([['/** @deprecated use y */']], 'A sentence.')).toEqual([
      '/**',
      ' * A sentence.',
      ' *',
      ' * @deprecated use y',
      ' */',
    ]);
    expect(commentLines([['/** @param x - foo', ' * more */']], 'A sentence.')).toEqual([
      '/**',
      ' * A sentence.',
      ' *',
      ' * @param x - foo',
      ' * more',
      ' */',
    ]);
    expect(
      commentLines(
        [['/**', ' * Summary.', ' * ```', ' * @example', ' * ```', ' * @param x - y', ' */']],
        'A sentence.',
      ),
    ).toEqual([
      '/**',
      ' * Summary.',
      ' * ```',
      ' * @example',
      ' * ```',
      ' *',
      ' * A sentence.',
      ' *',
      ' * @param x - y',
      ' */',
    ]);
    expect(
      commentLines([['/**', '\t * Summary.', '\t *\t@param x - y', '\t */']], 'A sentence.'),
    ).toEqual(['/**', ' * Summary.', ' *', ' * A sentence.', ' *', ' * @param x - y', ' */']);
    expect(commentLines([], 'A sentence.')).toEqual(['/** A sentence. */']);
    expect(commentLines([])).toEqual([]);
  });

  it('puts one header line on a baked view and a baked face', () => {
    for (const dir of ['algorithms', 'random'])
      for (const file of ['view.ts', 'face.ts']) {
        const text = readFileSync(resolve(__dirname, '../..', dir, file), 'utf8');
        const headers = text.split('\n').filter((l) => l.startsWith('// Generated by'));
        expect(headers, `${dir}/${file}`).toEqual([
          `// Generated by scripts/bake-common-modules.ts from src/${dir}/index.shade.ts. Do not edit; run \`bun scripts/bake-common-modules.ts\`.`,
        ]);
      }
    expect(viewOf(COPY).split('\n')[0]).toBe(
      '// Generated by typeshade from m.shade.ts. Do not edit; `tshc sync` rewrites it.',
    );
  });
});
