// Verifies: Rule 8.8
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';
import { emitModuleAt } from '../../backends/wgsl.js';
import type { ModuleDecl } from '../../ir/index.js';
import { buildManifest } from '../../manifest.js';
import { fnEffectsOf, fnWrites } from '../effects.js';
import { lowerKernel } from '../kernel-lower.js';
import { collectMutatedRoots } from '../opt/expr-utils/roots.js';
import { proveKernels } from '../parallel-loop.js';

const STORAGE = 'texture_storage_2d<"rgba8unorm", "write">';
const program = (body: string): string => `"use typeshade";\n${body}`;
const taken = (body: string): ModuleDecl => bothTake(program(body)).result.module;

const changedBy = (m: ModuleDecl, fn: string): string[] => {
  const out = new Set<string>();
  collectMutatedRoots(m.funcs.find((f) => f.name === fn)!.body, out, fnWrites(m));
  const { params } = m.funcs.find((f) => f.name === fn)!;
  const known = [...params, ...m.bindings].map((x) => x.name);
  return known.filter((name) => out.has(name)).sort();
};

describe('what a function writes through a parameter is told apart from what it writes by name', () => {
  const CLASH = `declare const o: storage<array<vec4f>>;
declare const b: ${STORAGE};
declare const u: storage<array<f32>>;
function put(o: ${STORAGE}, i: u32) { textureStore(o, vec2u(i, 0), vec4(1.)); }
function through(o: ${STORAGE}, i: u32) { put(o, i); }
@compute([1]) export function m1(id: builtin<"global_invocation_id">) { through(b, id.x); u[id.x] = 1.; }
@compute([1]) export function m2(id: builtin<"global_invocation_id">) { u[0] = o[id.x].x; }`;

  it('as a position, through each call, and the caller names its own argument', () => {
    const m = taken(CLASH);
    const writes = fnWrites(m);
    for (const fn of ['put', 'through'])
      expect(fnEffectsOf(fn, writes)).toEqual({ outside: new Set(), params: new Set([0]) });
    expect(changedBy(m, 'm1')).toEqual(['b', 'u']);
  });

  it('so an entry of the manifest has no binding whose name is only the name of a parameter', () => {
    const { entries } = buildManifest(taken(CLASH));
    expect(entries.map((e) => [e.name, e.bindings])).toEqual([
      [
        'm1',
        [
          { name: 'b', writes: true },
          { name: 'u', writes: true },
        ],
      ],
      [
        'm2',
        [
          { name: 'o', writes: false },
          { name: 'u', writes: true },
        ],
      ],
    ]);
  });

  it('so a kernel loop runs on the GPU though a parameter below it has the name of a binding', () => {
    const m = taken(`declare const t: ${STORAGE};
function put(t: ${STORAGE}, p: vec2u) { textureStore(t, p, vec4(1.)); }
export function f(q: ${STORAGE}, xs: array<f32>) {
  for (let i: u32 = 0; i < xs.length; i++) { put(q, vec2u(i % 4, i / 4)); }
}
@compute([1]) export function main(id: builtin<"global_invocation_id">) { put(t, id.xy); }`);
    const [proof] = proveKernels(m);
    expect(proof!.loops.map((loop) => loop.ok)).toEqual([true]);
    expect(
      'noGpu' in
        lowerKernel(
          m.funcs.find((f) => f.name === 'f')!,
          m,
          proof!,
        ),
    ).toBe(false);
  });
});

describe('a function that only reads a texture changes nothing', () => {
  const READER = `declare const tex: texture_2d<f32>;
function look(t: texture_2d<f32>, p: vec2i): vec4 {
  let a = vec4(0.);
  for (let i = 0; i < 9; i++) { a += textureLoad(t, p + i, 0); if (a.x > 5.) { break; } }
  return a;
}
`;
  const entry = (body: string): ModuleDecl =>
    taken(
      `${READER}@fragment export function fs(p: builtin<"position">): location<0, vec4> { ${body} }`,
    );
  const count = (text: string, part: string): number => text.split(part).length - 1;
  const entryOf = (m: ModuleDecl, level: 'O1' | 'O2'): string =>
    emitModuleAt(m, level).split('fn fs(')[1]!;

  it('and its caller keeps the texture as unchanged', () => {
    const m = entry('return look(tex, vec2i(p.xy));');
    expect(fnEffectsOf('look', fnWrites(m))).toEqual({ outside: new Set(), params: new Set() });
    expect(changedBy(m, 'fs')).toEqual([]);
  });

  it('so two equal reads around the call are one', () => {
    const m = entry(
      'const a = textureLoad(tex, vec2i(p.xy), 0); const b = look(tex, vec2i(3, 4)); return a + b + textureLoad(tex, vec2i(p.xy), 0);',
    );
    for (const level of ['O1', 'O2'] as const)
      expect(count(entryOf(m, level), 'textureLoad(')).toBe(1);
  });

  it('so a read leaves a loop that calls it', () => {
    const m = entry(
      'let r = vec4(0.); for (let i = 0; i < 64; i++) { r += textureLoad(tex, vec2i(3, 4), 0) + look(tex, vec2i(i, 0)); if (r.x > 900.) { break; } } return r;',
    );
    const [before] = entryOf(m, 'O2').split('for (');
    expect(before).toContain('textureLoad(tex, vec2<i32>(3, 4), 0u)');
  });
});

describe('a store through a name of a texture that nothing resolves', () => {
  it('counts as a store into each texture', () => {
    const RW = 'texture_storage_2d<"r32float", "read_write">';
    const { result, compiler } = bothHalves(
      program(`function either(z: ${RW}, y: ${RW}, n: u32) {
  let q = z; if (n > 2) { q = y; } textureStore(q, vec2u(0, 0), vec4(1.));
}
export function f(out: array<f32>, t: ${RW}, u: ${RW}, n: u32) { either(t, u, n); out[0] = 1.; }`),
    );
    expect(compiler).toEqual([]);
    expect(changedBy(result.module, 'f')).toEqual(expect.arrayContaining(['out', 't', 'u']));
  });
});
