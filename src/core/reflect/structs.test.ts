// Verifies: Rule 6.8, Rule 11.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import {
  arrayT,
  atomicU32T,
  boolT,
  f32T,
  matT,
  samplerT,
  structT,
  texture2dfT,
  u32T,
  vec4fT,
  type ModuleDecl,
  type StructDecl,
} from '../ir/index.js';
import { reflect } from '../reflect.js';
import type { FieldShape } from './field-shape.js';
import { buildManifest } from '../manifest.js';
import { emitModule } from '../emit.js';
import { wgslBackend } from '../backends/wgsl.js';

const moduleOf = (source: string): ModuleDecl => {
  const r = compile(source);
  expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  return r.module;
};

const irModule = (structs: StructDecl[]): ModuleDecl => ({
  consts: [],
  structs,
  bindings: [],
  funcs: [],
});

const HELPER_ONLY = `"use typeshade";
export interface Params { origin: vec2; planeInfo: array<vec4i, 4>; A: vec4; }
export function lift(p: Params): f32 { return p.origin.x + f32(p.planeInfo[0].x) + p.A.w; }
`;

const TWO_LAYOUTS = `"use typeshade";
export interface Params { ops: array<vec4i, 8>; ranges: array<f32, 4>; m: vec4u; }
declare const params: uniform<Params>;
@compute([1]) export function main() { const x = params.ranges[1] + f32(params.m.x); }
`;

const offsets = (l: { fields: readonly { name: string; offset: number; size: number }[] }) =>
  l.fields.map((f) => [f.name, f.offset, f.size]);

describe('reflect().structs of a module that holds helpers and no binding (#2160)', () => {
  const r = reflect(moduleOf(HELPER_ONLY));

  it('lists the struct a helper takes, and no binding names it', () => {
    expect(r.uniforms).toEqual([]);
    expect(r.storage).toEqual([]);
    expect(r.bindGroups).toEqual([]);
    expect(r.structs.map((s) => [s.name, s.emitted])).toEqual([['Params', 'Params']]);
  });

  it('gives its std140 and its std430 layout, both of size 96', () => {
    const [params] = r.structs;
    expect([params!.uniform!.size, params!.uniform!.align]).toEqual([96, 16]);
    expect([params!.storage!.size, params!.storage!.align]).toEqual([96, 16]);
    const expected = [
      ['origin', 0, 8],
      ['planeInfo', 16, 64],
      ['A', 80, 16],
    ];
    expect(offsets(params!.uniform!)).toEqual(expected);
    expect(offsets(params!.storage!)).toEqual(expected);
  });

  it('gives each field its shape, with the stride the record states', () => {
    const fields = r.structs[0]!.uniform!.fields;
    expect(fields.map((f) => f.shape)).toEqual([
      { kind: 'vector', type: 'f32', size: 2 },
      { kind: 'array', length: 4, stride: 16, element: { kind: 'vector', type: 'i32', size: 4 } },
      { kind: 'vector', type: 'f32', size: 4 },
    ]);
  });

  it('declares in the emitted WGSL the struct that the record lists', () => {
    const text = emitModule(moduleOf(HELPER_ONLY), wgslBackend);
    expect(text).toContain('struct Params {');
    expect(text).toContain('planeInfo: array<vec4<i32>, 4>,');
  });

  it('gives the manifest the same offsets, with no binding', () => {
    const m = moduleOf(HELPER_ONLY);
    const packed = buildManifest(m).structs;
    expect(packed.map((s) => s.name)).toEqual(['Params']);
    expect(packed[0]!.uniform).toEqual(reflect(m).structs[0]!.uniform);
    expect(packed[0]!.storage).toEqual(reflect(m).structs[0]!.storage);
    expect(offsets(packed[0]!.storage!)).toEqual(offsets(r.structs[0]!.storage!));
  });
});

describe('reflect().structs lists both layouts where they differ (#2162)', () => {
  const m = moduleOf(TWO_LAYOUTS);
  const r = reflect(m);
  const params = r.structs.find((s) => s.name === 'Params')!;

  it('measures std140 at 208 and std430 at 160', () => {
    expect(params.uniform!.size).toBe(208);
    expect(params.storage!.size).toBe(160);
    expect(offsets(params.uniform!)).toEqual([
      ['ops', 0, 128],
      ['ranges', 128, 64],
      ['m', 192, 16],
    ]);
    expect(offsets(params.storage!)).toEqual([
      ['ops', 0, 128],
      ['ranges', 128, 16],
      ['m', 144, 16],
    ]);
  });

  it('publishes the stride of each array in its shape', () => {
    const shapeOf = (rule: 'uniform' | 'storage', name: string) =>
      params[rule]!.fields.find((f) => f.name === name)!.shape;
    expect(shapeOf('uniform', 'ranges')).toEqual({
      kind: 'array',
      length: 4,
      stride: 16,
      element: { kind: 'scalar', type: 'f32' },
    });
    expect(shapeOf('storage', 'ranges')).toEqual({
      kind: 'array',
      length: 4,
      stride: 4,
      element: { kind: 'scalar', type: 'f32' },
    });
    expect(shapeOf('uniform', 'ops')).toEqual({
      kind: 'array',
      length: 8,
      stride: 16,
      element: { kind: 'vector', type: 'i32', size: 4 },
    });
  });

  it('equals the layout of `uniforms` for a struct that a uniform binding names', () => {
    expect(r.uniforms).toHaveLength(1);
    expect<unknown>(r.uniforms[0]).toEqual(params.uniform);
  });

  it('equals the layout of `storage` for a struct that a storage binding names', () => {
    const storageSource = `"use typeshade";
export interface Params { ops: array<vec4i, 8>; ranges: array<f32, 4>; m: vec4u; }
declare const params: storage<Params>;
@compute([1]) export function main() { const x = params.ranges[1] + f32(params.m.x); }
`;
    const s = reflect(moduleOf(storageSource));
    expect(s.storage).toHaveLength(1);
    expect<unknown>(s.storage[0]).toEqual(s.structs[0]!.storage);
    expect(s.storage[0]!.size).toBe(160);
  });

  it('puts the offsets of the record in the manifest, equal to reflect()', () => {
    const packed = buildManifest(m).structs.find((s) => s.name === 'Params')!;
    expect(packed.uniform).toEqual(params.uniform);
    expect(packed.storage).toEqual(params.storage);
    expect(JSON.parse(JSON.stringify(packed))).toEqual(packed);
  });
});

describe('the emitted WGSL declares the struct whose offsets reflect() lists', () => {
  const source = `"use typeshade";
export interface Params { ops: array<vec4i, 8>; ranges: array<f32, 4>; m: vec4u; d: f64; }
declare const params: uniform<Params>;
@compute([1]) export function main() { const x = params.ranges[1] + f32(params.d); }
`;
  const m = moduleOf(source);
  const text = emitModule(m, wgslBackend);
  const body = (name: string) =>
    new RegExp(`struct ${name} \\{\\n([\\s\\S]*?)\\n\\}`).exec(text)![1]!.split('\n');

  it('declares the members in the order of the layout, and the padding wrapper has the stride of the shape', () => {
    const params = reflect(m).structs[0]!.uniform!;
    const members = body('Params').map((line) =>
      /^\s*(?:@align\((\d+)\) )?(\w+): (.+),$/.exec(line)!,
    );
    expect(members.map((x) => x[2])).toEqual(params.fields.map((f) => f.emitted));
    members.forEach((x, i) => {
      const field = params.fields[i]!;
      if (x[1] !== undefined) expect(field.offset % Number(x[1])).toBe(0);
      const wrapped = /^array<(_Pad16_\w+), (\d+)>$/.exec(x[3]!);
      if (wrapped) {
        const size = Number(/@size\((\d+)\)/.exec(body(wrapped[1]!).join('\n'))![1]);
        expect(field.shape).toMatchObject({
          kind: 'array',
          length: Number(wrapped[2]),
          stride: size,
        });
      } else if (field.shape !== undefined) {
        expect(x[3]!.replace(/ /g, '')).toBe(field.type);
      }
    });
  });

  it('leaves the padding wrapper and the emulated-double structs out of the list', () => {
    expect(text).toContain('struct _Pad16_f32');
    expect(reflect(m).structs.map((s) => s.name)).toEqual(['Params']);
  });

  it('gives the emulated-double field no shape and the others one', () => {
    const fields = reflect(m).structs[0]!.uniform!.fields;
    expect(fields.map((f) => [f.name, f.shape !== undefined])).toEqual([
      ['ops', true],
      ['ranges', true],
      ['m', true],
      ['d', false],
    ]);
  });
});

describe('reflect().structs leaves out what the author did not write for a host', () => {
  it('leaves out a struct that is only the interface of an entry', () => {
    const m = moduleOf(`"use typeshade";
export interface Light { dir: vec3; k: f32; }
declare const light: uniform<Light>;
interface VsOut { pos: builtin<"position">; uv: location<0, vec2>; }
@vertex export function vs(p: location<0, vec2>): VsOut {
  return { pos: vec4(p, 0., 1.), uv: p };
}
interface Color { color: location<0, vec4>; }
@fragment export function fs(i: VsOut): Color { return { color: vec4(i.uv, light.k, 1.) }; }
`);
    expect(reflect(m).structs.map((s) => s.name)).toEqual(['Light']);
    const packed = buildManifest(m).structs;
    expect(packed.map((s) => s.name).sort()).toEqual(['Color', 'Light', 'VsOut']);
    expect(packed.filter((s) => s.uniform !== undefined).map((s) => s.name)).toEqual(['Light']);
  });

  it('lists a nested struct, so a shape of kind struct resolves by name', () => {
    const m = moduleOf(`"use typeshade";
export interface Inner { a: f32; v: vec3; }
export interface Outer { i: Inner; m: mat3x3; }
export function f(o: Outer): f32 { return o.i.a + o.m[0].x; }
`);
    const r = reflect(m);
    expect(r.structs.map((s) => s.name)).toEqual(['Inner', 'Outer']);
    const outer = r.structs.find((s) => s.name === 'Outer')!;
    expect(outer.uniform!.fields[0]!.shape).toEqual({ kind: 'struct', name: 'Inner' });
    expect(r.structs.some((s) => s.name === 'Inner')).toBe(true);
  });
});

describe('reflect().structs gives a layout where it is valid and none where it is not', () => {
  const holds = (...fields: StructDecl['fields'][number][]) => {
    const r = reflect(irModule([{ name: 'S', fields }])).structs[0]!;
    return [r.uniform !== undefined, r.storage !== undefined];
  };
  const field = (type: StructDecl['fields'][number]['type']) => ({ name: 'a', type });

  it('gives both for a struct of plain fields', () => {
    expect(holds(field(f32T), { name: 'b', type: vec4fT })).toEqual([true, true]);
  });

  it('gives none for a bool', () => {
    expect(holds(field(boolT))).toEqual([false, false]);
  });

  it('gives none for a handle type', () => {
    expect(holds(field(samplerT))).toEqual([false, false]);
    expect(holds(field(texture2dfT))).toEqual([false, false]);
  });

  it('gives storage and no uniform for a two-row matrix', () => {
    expect(holds(field(matT(2, 2)))).toEqual([false, true]);
    expect(holds(field(matT(4, 2)))).toEqual([false, true]);
  });

  it('gives storage and no uniform for a runtime-sized array as the last field', () => {
    expect(holds({ name: 'n', type: u32T }, { name: 'xs', type: arrayT(vec4fT) })).toEqual([
      false,
      true,
    ]);
  });

  it('gives none for a runtime-sized array that is not the last field', () => {
    expect(holds({ name: 'xs', type: arrayT(vec4fT) }, { name: 'n', type: u32T })).toEqual([
      false,
      false,
    ]);
  });

  it('gives storage and no uniform for an atomic, directly, nested and in an array, in reflect() and the manifest', () => {
    const holder: StructDecl = { name: 'Holder', fields: [{ name: 'n', type: atomicU32T }] };
    const m = irModule([
      holder,
      { name: 'Direct', fields: [field(atomicU32T)] },
      { name: 'Nested', fields: [field(structT('Holder'))] },
      { name: 'Counts', fields: [field(arrayT(atomicU32T, 4))] },
      { name: 'Many', fields: [field(arrayT(structT('Holder'), 2))] },
    ]);
    const listed = reflect(m).structs;
    expect(listed.map((s) => [s.name, s.uniform !== undefined, s.storage !== undefined])).toEqual(
      ['Holder', 'Direct', 'Nested', 'Counts', 'Many'].map((n) => [n, false, true]),
    );
    const packed = buildManifest(m).structs;
    expect(packed.map((s) => [s.name, s.uniform, s.storage])).toEqual(
      listed.map((s) => [s.name, s.uniform, s.storage]),
    );
  });

  it('gives none for a struct that holds one with no layout', () => {
    const inner: StructDecl = { name: 'In', fields: [field(boolT)] };
    const outer: StructDecl = { name: 'Out', fields: [field(structT('In'))] };
    const r = reflect(irModule([inner, outer])).structs;
    expect(r.map((s) => [s.name, s.uniform !== undefined, s.storage !== undefined])).toEqual([
      ['In', false, false],
      ['Out', false, false],
    ]);
  });
});

const structNamesOf = (shape: FieldShape | undefined): string[] =>
  shape === undefined
    ? []
    : shape.kind === 'struct'
      ? [shape.name]
      : shape.kind === 'array'
        ? structNamesOf(shape.element)
        : [];

describe('every shape of kind struct resolves in reflect().structs', () => {
  const REPRO = `"use typeshade";
export interface DF64VecX { a: f32; }
export interface _Pad16_mine { b: f32; }
export interface Z { d: DF64VecX; e: _Pad16_mine; }
export function g(z: Z): f32 { return z.d.a + z.e.b; }
`;
  const ARRAY_OF_STRUCTS = `"use typeshade";
export interface Inner { a: f32; v: vec3; }
export interface Outer { xs: array<Inner, 2>; i: Inner; }
export function f(o: Outer): f32 { return o.xs[0].a + o.i.a; }
`;

  it('lists a struct of the author whose name the compiler also uses for its own', () => {
    expect(reflect(moduleOf(REPRO)).structs.map((s) => s.name)).toEqual([
      'DF64VecX',
      '_Pad16_mine',
      'Z',
    ]);
    expect(buildManifest(moduleOf(REPRO)).structs.map((s) => s.name)).toEqual([
      'DF64VecX',
      '_Pad16_mine',
      'Z',
    ]);
  });

  for (const [name, source] of [
    ['a struct named like a compiler-made one', REPRO],
    ['a struct inside an array', ARRAY_OF_STRUCTS],
    ['a struct and an array under a uniform binding', TWO_LAYOUTS],
    ['the helper-only module', HELPER_ONLY],
  ] as const)
    it(`names a listed struct in each shape of ${name}`, () => {
      const r = reflect(moduleOf(source));
      const listed = new Set(r.structs.map((s) => s.name));
      const named = r.structs.flatMap((s) =>
        [s.uniform, s.storage].flatMap((l) =>
          (l?.fields ?? []).flatMap((f) => structNamesOf(f.shape)),
        ),
      );
      for (const n of named) expect(listed.has(n)).toBe(true);
    });
});

describe('reflect() with console: gpu lists what the manifest lists', () => {
  const source = `"use typeshade";
export interface Params { k: f32; }
declare const params: uniform<Params>;
@compute([1]) export function main() { console.log(params.k); }
`;

  it('leaves out the _Console struct the compiler adds, as the manifest does', () => {
    const m = moduleOf(source);
    const gpu = reflect(m, { console: 'gpu' }).structs;
    expect(gpu.map((s) => s.name)).toEqual(['Params']);
    const packed = buildManifest(m, { console: true }).structs;
    expect(packed.map((s) => s.name)).toEqual(['Params']);
    expect(packed.map((s) => [s.name, s.uniform, s.storage])).toEqual(
      gpu.map((s) => [s.name, s.uniform, s.storage]),
    );
    expect(reflect(m).structs).toEqual(gpu);
  });
});

describe('a list of lists has no uniform layout, where the compiler refuses it in a uniform', () => {
  const holds = (type: string) => {
    const m = moduleOf(`"use typeshade";
export interface Ar { aa: ${type}; }
declare const ar: storage<Ar>;
@compute([1]) export function main() { const x = ar.aa[0]; }
`);
    const listed = reflect(m).structs;
    const packed = buildManifest(m).structs;
    expect(packed.map((s) => [s.uniform, s.storage])).toEqual(
      listed.map((s) => [s.uniform, s.storage]),
    );
    return [listed[0]!.uniform !== undefined, listed[0]!.storage !== undefined];
  };

  it('gives storage and no uniform for an array of arrays', () => {
    expect(holds('array<array<f32, 2>, 3>')).toEqual([false, true]);
    expect(holds('array<array<vec4, 2>, 3>')).toEqual([false, true]);
  });

  it('gives both for the neighbours the compiler takes in a uniform', () => {
    expect(holds('array<vec4, 3>')).toEqual([true, true]);
    expect(holds('array<f32, 3>')).toEqual([true, true]);
  });

  it('refuses the same binding that the layout refuses', () => {
    const source = (space: string) => `"use typeshade";
export interface Ar { aa: array<array<f32, 2>, 3>; }
declare const ar: ${space}<Ar>;
@compute([1]) export function main() { const x = ar.aa[0][0]; }
`;
    expect(compile(source('uniform')).diagnostics.map((d) => d.message)).toEqual([
      expect.stringContaining('a list of lists'),
    ]);
    expect(compile(source('storage')).diagnostics).toEqual([]);
  });
});
