import { describe, expect, it } from 'bun:test';
import { keepHelpers } from '../testing/keep-helpers.js';
import { bothTake } from '../../testing/both-halves.js';

const fragmentOf = (source: string): string =>
  keepHelpers(() => bothTake(`"use typeshade"\n${source}`).result.glsl?.fragment ?? '')();

describe('a storage buffer is read from a data texture', () => {
  it('reads an array of structs at the std430 lane of each field, as the host packs it', () => {
    const text = fragmentOf(`class P { a: f32; v: vec2; k: u32; n: i32 }
declare const xs: storage<array<P>>;
@fragment export function fs(i: location<0, u32, { interpolate: "flat" }>): vec4 {
  return vec4(xs[i].a, xs[i].v.x + f32(xs[i].k), f32(xs[i].n), 1.)
}`);
    expect(text).toContain('uniform usampler2D xs;');
    expect(text).toContain('uint _cse1 = (i * 6u);');
    expect(text).toContain('uint _cse0 = (_cse1 + 2u);');
    expect(text).toContain('uintBitsToFloat(_sfetchU(xs, int(_cse1)))');
    expect(text).toContain(
      'vec2(uintBitsToFloat(_sfetchU(xs, int(_cse0))), uintBitsToFloat(_sfetchU(xs, int((_cse0 + 1u)))))',
    );
    expect(text).toContain('float(_sfetchU(xs, int((_cse1 + 4u))))');
    expect(text).toContain('float(int(_sfetchU(xs, int((_cse1 + 5u)))))');
  });
  it('keeps a struct of f32 fields in the f32 texture and rounds a vec3 to four lanes', () => {
    const text = fragmentOf(`class Q { a: f32; v: vec3; w: vec2 }
declare const xs: storage<array<Q>>;
@fragment export function fs(i: location<0, u32, { interpolate: "flat" }>): vec4 {
  return vec4(xs[i].a, xs[i].v.z, xs[i].w.y, 1.)
}`);
    expect(text).toContain('uniform highp sampler2D xs;');
    expect(text).toContain('uint _cse2 = (i * 12u);');
    expect(text).toContain('uint _cse0 = (_cse2 + 4u);');
    expect(text).toContain('uint _cse1 = (_cse2 + 8u);');
    expect(text).toContain(
      'vec3(_sfetch(xs, int(_cse0)), _sfetch(xs, int((_cse0 + 1u))), _sfetch(xs, int((_cse0 + 2u))))',
    );
  });
  it('picks the sampler of each array by its element, and the lanes of a vector by its stride', () => {
    const text = fragmentOf(`declare const ids: storage<array<u32>>;
declare const vs: storage<array<vec3i>>;
declare const fl: storage<array<f32>>;
declare const vf: storage<array<vec3>>;
@fragment export function fs(i: location<0, i32, { interpolate: "flat" }>): vec4 {
  return vec4(f32(ids[i]) + f32(vs[i].y) + fl[i] + vf[i].z, 0., 0., 1.)
}`);
    expect(text).toContain(
      'uniform usampler2D ids;\n\nuniform isampler2D vs;\n\nuniform highp sampler2D fl;\n\nuniform highp sampler2D vf;',
    );
    expect(text).toMatch(/\}\n\nuint _sfetchU\(usampler2D t, int i\) \{[^}]*\}\n\nint _sfetchI\(/u);
    expect(text).toContain('uint _cse2 = (uint(i) * 4u);');
    expect(text).toContain('float(_sfetchU(ids, int(i)))');
    expect(text).toContain(
      'ivec3(_sfetchI(vs, int(_cse2)), _sfetchI(vs, int(_cse0)), _sfetchI(vs, int(_cse1)))',
    );
  });
  it('converts a literal index by its value and a variable index with u32()', () => {
    const text = fragmentOf(`declare const fl: storage<array<f32>>;
declare const vs: storage<array<vec2u>>;
@fragment export function fs(i: location<0, i32, { interpolate: "flat" }>): vec4 {
  return vec4(fl[3] + f32(vs[1].y), fl[i], 0., 1.)
}`);
    expect(text).toContain('_sfetch(fl, int(3))');
    expect(text).toContain('_sfetchU(vs, int(2u)), _sfetchU(vs, int(3u))');
  });
  it('types an integer element as the integer it holds, so integer division uses its helper', () => {
    const text = fragmentOf(`declare const ia: storage<array<i32>>;
declare const ua: storage<array<u32>>;
@fragment export function fs(i: location<0, i32, { interpolate: "flat" }>): vec4 {
  return vec4(f32(ia[i] / i), f32(ua[i] / u32(i)), 0., 1.)
}`);
    expect(text).toContain('_idiv(_sfetchI(ia, int(i)), i)');
    expect(text).toContain('_udiv(_sfetchU(ua, int(i)), uint(i))');
  });
});
