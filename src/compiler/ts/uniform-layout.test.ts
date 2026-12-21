// Verifies: Rule 6.8 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compile } from './compile.js';
import { compileTsSource } from './source-file.js';
import { TS_CODES } from './codes.js';
import { reflect } from '../../core/reflect.js';
import { padUniformArrays } from '../../core/passes/uniform-layout.js';
import { emitModuleAt } from '../../core/backends/wgsl.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';

function compiled(source: string) {
  const c = compile(`"use typeshade"\n${source}`);
  expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  return c;
}

function diagnose(source: string): { code?: string; message: string } {
  const r = compileTsSource(`"use typeshade"\n${source}`);
  const first = r.diagnostics.find((d) => d.category === 'error');
  expect(first, 'expected a diagnostic, got none').toBeDefined();
  return { code: first!.code, message: first!.message };
}

const SCALAR_ARRAY = `interface U { xs: array<f32, 4>; k: f32 }
declare const U_: uniform<U>
@fragment export function fs(): vec4 { return vec4(U_.xs[1] * U_.k) }`;

describe('a uniform array is padded to a 16-byte element stride', () => {
  it('pads a scalar array in a uniform to stride 16 and reflect() agrees', () => {
    const c = compiled(SCALAR_ARRAY);
    expect(c.wgsl).toContain('struct _Pad16_f32 {\n  @size(16) v: f32,\n}');
    expect(c.wgsl).toContain('@align(16) xs: array<_Pad16_f32, 4>,');
    expect(c.wgsl).toContain('U_.xs[1].v');
    expect(c.wgsl).not.toContain('U_.xs[1] ');
    const u = reflect(c.module).uniforms[0]!;
    expect(u.size).toBe(80);
    expect(u.fields.map((f) => [f.name, f.offset, f.size])).toEqual([
      ['xs', 0, 64],
      ['k', 64, 4],
    ]);
  });

  it('aligns the member as well as the element, so a scalar may precede the array', () => {
    const c = compiled(`interface U { k: f32; xs: array<f32, 3> }
declare const U_: uniform<U>
@fragment export function fs(): vec4 { return vec4(U_.k * U_.xs[2]) }`);
    expect(c.wgsl).toContain('@align(16) xs: array<_Pad16_f32, 3>,');
    const u = reflect(c.module).uniforms[0]!;
    expect(u.fields.map((f) => [f.name, f.offset])).toEqual([
      ['k', 0],
      ['xs', 16],
    ]);
    expect(u.size).toBe(64);
  });

  it('pads a struct element whose own stride is under 16, and sizes the wrapper after it', () => {
    const flat = compiled(`interface P { a: f32; b: f32 }
interface U { ps: array<P, 3>; k: f32 }
declare const U_: uniform<U>
@fragment export function fs(): vec4 { return vec4(U_.ps[1].a * U_.k) }`);
    expect(flat.wgsl).toContain('@size(16) v: P,');
    expect(flat.wgsl).toContain('@align(16) ps: array<_Pad16_struct_P, 3>,');
    expect(flat.wgsl).toContain('U_.ps[1].v.a');
    expect(reflect(flat.module).uniforms[0]!.fields.map((f) => [f.name, f.offset])).toEqual([
      ['ps', 0],
      ['k', 48],
    ]);

    const nested = compiled(`interface Item { xs: array<f32, 2>; n: f32 }
interface U { items: array<Item, 2>; k: f32 }
declare const U_: uniform<U>
@fragment export function fs(): vec4 { return vec4(U_.items[1].xs[0] * U_.k) }`);
    expect(nested.wgsl).toContain('items: array<Item, 2>,');
    expect(nested.wgsl).not.toContain('_Pad16_struct_Item');
    expect(nested.wgsl).toContain('@align(16) xs: array<_Pad16_f32, 2>,');
    expect(reflect(nested.module).uniforms[0]!.fields.map((f) => [f.name, f.offset])).toEqual([
      ['items', 0],
      ['k', 96],
    ]);
  });

  it('aligns a member whose element needs NO wrapper, which is the other half of the rule', () => {
    const c = compiled(`interface P { a: f32; b: f32; c: f32; d: f32 }
interface U { k: f32; ps: array<P, 2> }
declare const U_: uniform<U>
@fragment export function fs(): vec4 { return vec4(U_.k * U_.ps[1].a) }`);
    expect(c.wgsl).toContain('@align(16) ps: array<P, 2>,');
    expect(c.wgsl).not.toContain('_Pad16');
    const u = reflect(c.module).uniforms[0]!;
    expect(u.fields.map((f) => [f.name, f.offset])).toEqual([
      ['k', 0],
      ['ps', 16],
    ]);
    expect(u.size).toBe(48);
  });

  it('aligns and sizes a struct member to 16, as reflect() reports it, where WGSL alone does not', () => {
    const c = compiled(`interface In { a: f32 }
interface U { k: f32; inner: In; w: f32 }
declare const U_: uniform<U>
@fragment export function fs(): vec4 { return vec4(U_.k + U_.inner.a + U_.w) }`);
    expect(c.wgsl).toContain('@align(16) @size(16) inner: In,');
    const u = reflect(c.module).uniforms[0]!;
    expect(u.fields.map((f) => [f.name, f.offset])).toEqual([
      ['k', 0],
      ['inner', 16],
      ['w', 32],
    ]);
  });

  it('aligns a vec2f64 member, which the f64 emulation makes a struct (DF64Vec2)', () => {
    const c = compiled(`interface Affine { k: f64; shift: vec2f64 }
declare const A: uniform<Affine>
declare const out: storage<array<f64>, "read_write">
@compute([1]) export function m() { out[0] = A.k + A.shift.x }`);
    expect(c.wgsl).toContain('@align(16) shift: DF64Vec2,');
    const u = reflect(c.module).uniforms[0]!;
    expect(u.fields.map((f) => [f.name, f.offset])).toEqual([
      ['k', 0],
      ['shift', 16],
    ]);
  });

  it('refuses a struct member a uniform and storage would lay out differently', () => {
    const c = compile(`"use typeshade";
interface In { a: f32 }
interface U { k: f32; inner: In }
declare const U_: uniform<U>;
declare const S: storage<U, "read_write">;
@compute([1]) export function m() { S.k = U_.k + U_.inner.a; }`);
    expect(c.wgsl).toBeUndefined();
    expect(c.diagnostics.map((d) => [d.code, d.message])).toEqual([
      [
        'TS8015',
        "Backend emit failed: wgsl: struct 'U' is bound as a uniform AND as storage, and its field 'inner' is a struct In, which the two address spaces lay out differently (a uniform aligns a struct member to 16 bytes, storage does not). Declare one struct per address space.",
      ],
    ]);
  });

  it('declares a wrapper AFTER the struct it wraps, not before it', () => {
    const c = compiled(`interface Q { a: vec2 }
interface U { qs: array<Q, 2>; k: f32 }
declare const U_: uniform<U>
@fragment export function fs(): vec4 { return vec4(U_.qs[1].a.x * U_.k) }`);
    const wgsl = c.wgsl!;
    expect(wgsl).toContain('@size(16) v: Q,');
    expect(wgsl.indexOf('struct Q {')).toBeLessThan(wgsl.indexOf('struct _Pad16_struct_Q {'));
    expect(wgsl.indexOf('struct _Pad16_struct_Q {')).toBeLessThan(wgsl.indexOf('struct U {'));
    const scalar = compiled(SCALAR_ARRAY).wgsl!;
    expect(scalar.indexOf('struct _Pad16_f32 {')).toBeLessThan(scalar.indexOf('struct U {'));
  });

  it('is idempotent: a module already padded is returned unchanged, by identity', () => {
    const { module } = compiled(SCALAR_ARRAY);
    const once = padUniformArrays(module);
    expect(once).not.toBe(module);
    expect(padUniformArrays(once)).toBe(once);
  });

  it('pads at every optimization level, because it is a lowering and not an optimization', () => {
    const { module } = compiled(SCALAR_ARRAY);
    for (const level of ['O0', 'O1', 'O2'] as const) {
      expect(emitModuleAt(module, level), level).toContain('@align(16) xs: array<_Pad16_f32, 4>,');
    }
  });

  it('pads a vec2 array too, and leaves a vec4 array alone', () => {
    const c = compiled(`interface U { ws: array<vec2, 3>; vs: array<vec4, 2> }
declare const U_: uniform<U>
@fragment export function fs(): vec4 { return U_.vs[1] * U_.ws[2].x }`);
    expect(c.wgsl).toContain('struct _Pad16_vec2_f32_ {\n  @size(16) v: vec2<f32>,\n}');
    expect(c.wgsl).toContain('@align(16) ws: array<_Pad16_vec2_f32_, 3>,');
    expect(c.wgsl).toContain('  vs: array<vec4<f32>, 2>,');
    expect(c.wgsl).not.toContain('@align(16) vs:');
    expect(c.wgsl).toContain('U_.ws[2].v.x');
    expect(c.wgsl).not.toContain('_Pad16_vec4');
  });

  it('leaves a storage array unpadded, where WGSL has no such rule', () => {
    const c = compiled(`interface S { xs: array<f32, 4> }
declare const S_: storage<S>
@fragment export function fs(): vec4 { return vec4(S_.xs[1]) }`);
    expect(c.wgsl).toContain('xs: array<f32, 4>,');
    expect(c.wgsl).not.toContain('_Pad16');
    expect(reflect(c.module).storage[0]!.size).toBe(16);
  });

  it('leaves a uniform with no array byte-identical', () => {
    const c = compiled(`interface U { k: f32; v: vec4 }
declare const U_: uniform<U>
@fragment export function fs(): vec4 { return U_.v * U_.k }`);
    expect(c.wgsl).not.toContain('_Pad16');
    expect(c.wgsl).toContain('struct U {\n  k: f32,\n  v: vec4<f32>,\n}');
  });

  it('leaves the GLSL std140 block as it was', () => {
    const c = compiled(SCALAR_ARRAY);
    expect(c.glsl!.fragment).toContain('float[4] xs;');
    expect(c.glsl!.fragment).not.toContain('_Pad16');
    expect(c.glsl!.fragment).toContain('U_.xs[1]');
  });
});

describe('the rules a struct hides from the type map', () => {
  it.each([
    [
      'a bool in a uniform struct',
      `interface U { flag: bool; k: f32 }
declare const U_: uniform<U>
@fragment export function fs(): vec4 { return vec4(U_.k) }`,
      TS_CODES.LAYOUT,
      '"U.flag" is a bool; a uniform struct holds numeric scalars only ' +
        "(WGSL's host-shareable rule). Use u32.",
    ],
    [
      'a bool in a storage struct',
      `interface S { flag: bool }
declare const S_: storage<array<S>, "read_write">
@compute([64]) export function cs(g: builtin<"global_invocation_id">): void {
  S_[g.x].flag = true
}`,
      TS_CODES.LAYOUT,
      '"S.flag" is a bool; a storage struct holds numeric scalars only ' +
        "(WGSL's host-shareable rule). Use u32.",
    ],
    [
      'a vector of bools in a uniform struct',
      `class U { a: f32; b: vec3b }
declare const U_: uniform<U>
@fragment export function fs(): vec4 { return vec4(U_.a) }`,
      TS_CODES.LAYOUT,
      '"U.b" is a vec3b; a uniform binding holds no bool, alone or in a vector ' +
        "(WGSL's host-shareable rule). Use vec3u.",
    ],
    [
      'a vector of bools as a runtime array element in storage',
      `declare const xs: storage<array<vec2b>>
@fragment export function fs(): vec4 { return vec4(0.) }`,
      TS_CODES.LAYOUT,
      '"xs[]" is a vec2b; a storage binding holds no bool, alone or in a vector ' +
        "(WGSL's host-shareable rule). Use vec2u.",
    ],
    [
      'a vector of bools as the whole uniform',
      `declare const u: uniform<vec4b>
@fragment export function fs(): vec4 { return vec4(0.) }`,
      TS_CODES.LAYOUT,
      '"u" is a vec4b; a uniform binding holds no bool, alone or in a vector ' +
        "(WGSL's host-shareable rule). Use vec4u.",
    ],
    [
      'a runtime array that is not last',
      `interface S { xs: array<f32>; k: f32 }
declare const S_: storage<S>
@fragment export function fs(): vec4 { return vec4(S_.k) }`,
      TS_CODES.LAYOUT,
      '"S.xs" is a list of no fixed length and is not the last field of "S": nothing after ' +
        'it has an offset. Move it last, or give it a length.',
    ],
    [
      'a runtime array in a uniform',
      `interface U { xs: array<f32> }
declare const U_: uniform<U>
@fragment export function fs(): vec4 { return vec4(U_.xs[0]) }`,
      TS_CODES.LAYOUT,
      '"U.xs" is a list of no fixed length, which a uniform cannot hold: a uniform buffer ' +
        'has one size. Give it a length, array<T, N>, or declare "U_" as storage<T>.',
    ],
    [
      'an empty list',
      `interface U { xs: array<f32, 0> }
declare const U_: uniform<U>
@fragment export function fs(): vec4 { return vec4(U_.xs[0]) }`,
      TS_CODES.UNKNOWN_TYPE,
      "array<T, 0> is not a list. A list's length is a whole number from 1 to 2147483647; a list " +
        'whose length the shader does not know is array<T> in storage.',
    ],
  ])('refuses %s in one sentence', (_what, source, code, message) => {
    const d = diagnose(source);
    expect(d.code).toBe(code);
    expect(d.message).toBe(message);
  });

  it('keeps the shapes the rules allow', () => {
    const c = compiled(`interface S { k: f32; xs: array<f32> }
declare const S_: storage<S>
export function pick(on: bool): f32 { return on ? 1. : 0. }
@fragment export function fs(): vec4 { const on = S_.k > 0.; return vec4(pick(on) * S_.xs[0]) }`);
    expect(c.wgsl).toContain('xs: array<f32>,');
  });

  it('keeps a vector of bools where it holds no host-shared byte, and its remedy', () => {
    const c = compiled(`class U { a: f32; b: vec3u }
declare const U_: uniform<U>
let seen: vec3b = vec3b(false)
@fragment export function fs(): vec4 {
  const m = vec3f(U_.a) > vec3f(0.)
  seen = m
  return vec4(select(0., 1., all(seen) && U_.b.x > 0))
}`);
    expect(c.wgsl).toContain('b: vec3<u32>,');
    expect(c.wgsl).toContain('var<private> seen: vec3<bool>');
  });

  it('shows the editor the vector-of-bools refusal once, as the compiler says it', () => {
    const service = createTypeshadeLanguageService();
    service.openDocument(
      'a.ts',
      `"use typeshade";
class U { a: f32; b: vec3b; }
declare const U_: uniform<U>;
declare const xs: storage<array<vec2b>>;
@fragment export function fs(): vec4 { return vec4(U_.a); }`,
    );
    expect(service.getDiagnostics('a.ts').map((d) => [d.source, d.code, d.message])).toEqual([
      [
        'typeshade',
        TS_CODES.LAYOUT,
        '"U.b" is a vec3b; a uniform binding holds no bool, alone or in a vector ' +
          "(WGSL's host-shareable rule). Use vec3u.",
      ],
      [
        'typeshade',
        TS_CODES.LAYOUT,
        '"xs[]" is a vec2b; a storage binding holds no bool, alone or in a vector ' +
          "(WGSL's host-shareable rule). Use vec2u.",
      ],
    ]);
  });
});

describe('a two-row matrix in a uniform is refused (Rule 4.8, surface §40)', () => {
  const REMEDY = (c: number): string =>
    `mat${c}x2 in std140 is not supported — WGSL gives a two-row matrix a column stride of 8 ` +
    `and GLSL std140 rounds every column to 16, so the two targets would disagree on this ` +
    `field and every field after it; carry it as mat${c}x4 (measured: both targets stride 16) ` +
    `or as ${c} vec2 fields.`;
  const RENDER = (field: string): string => `"use typeshade"
class U { ${field}; k: f32 }
declare const u: uniform<U>
@vertex export function vs(): vec4 { return vec4(u.k, 0., 0., 1.) }
@fragment export function fs(): vec4 { return vec4(u.k, 0., 0., 1.) }`;

  it('refuses mat2x2, mat3x2, mat4x2 and mat2 with an error, and emits neither target', () => {
    for (const [field, cols] of [
      ['m: mat2x2', 2],
      ['m: mat3x2', 3],
      ['m: mat4x2', 4],
      ['m: mat2', 2],
      ['m: array<mat3x2, 2>', 3],
    ] as const) {
      const c = compile(RENDER(field));
      expect(c.diagnostics, field).toHaveLength(1);
      const d = c.diagnostics[0]!;
      expect(d.category, field).toBe('error');
      expect(d.code, field).toBe(TS_CODES.LAYOUT);
      expect(d.message, field).toContain(REMEDY(cols));
      expect(c.wgsl, field).toBeUndefined();
      expect(c.glsl, field).toBeUndefined();
    }
  });

  it('names the field that holds it, and refuses a bare uniform matrix too', () => {
    expect(diagnose(RENDER('m: mat3x2').replace('"use typeshade"\n', '')).message).toBe(
      `"U.m" is in a uniform: ${REMEDY(3)}`,
    );
    expect(
      diagnose(`declare const m: uniform<mat2x2>
@compute([64]) export function cs() { let x = m[0].x; }`).message,
    ).toBe(`"m" is in a uniform: ${REMEDY(2)}`);
  });

  it('keeps every other shape, and a two-row matrix in storage, where std430 agrees', () => {
    for (const field of ['m: mat2x4', 'm: mat2x3', 'm: mat3', 'm: mat4x3']) {
      const c = compile(RENDER(field));
      expect(c.diagnostics, field).toEqual([]);
      expect(c.wgsl, field).toBeDefined();
    }
    const s = compile(`"use typeshade";
class S { m: mat2x2; }
declare const s: storage<S, "read_write">;
@compute([64]) export function cs() { s.m = mat2x2(1., 0., 0., 1.); }`);
    expect(s.diagnostics.filter((d) => d.code === TS_CODES.LAYOUT)).toEqual([]);
  });
});
