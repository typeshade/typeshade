import { describe, expect, it } from 'bun:test';
import { emitGlslModule, type ModuleDecl, type ShaderType } from 'typeshade';
import { f32T, structT, vec4fT } from 'typeshade/core/ir';
import { bothTake } from '../../../testing/both-halves.js';
import { FsOut, varref } from '../../testing/glsl-uniform-module.js';

const FS = (value: string): string =>
  `@fragment export function fs(p: builtin<"position">): vec4 { return vec4(${value}, 0, 1); }`;

describe('glsl-es300 storage emulation of doubles (OD-11)', () => {
  const lanesRead = (elem: string, value: string): number[] => {
    const { result } = bothTake(
      `"use typeshade";\ndeclare const xs: storage<array<${elem}>>;\n${FS(`${value}, 0`)}`,
    );
    const fragment = result.glsl?.fragment ?? '';
    const reads = [...fragment.matchAll(/_sfetchU?\(xs, int\((\d+)u\)\)/g)];
    expect(reads.length).toBe([...fragment.matchAll(/_sfetchU?\(xs/g)].length);
    return reads.map((m) => Number(m[1]));
  };

  it.each([
    ['f64', 'f32(xs[3])', [6, 7]],
    ['vec2f64', 'f32(xs[3].y)', [13, 15]],
    ['vec3f64', 'f32(xs[3].y)', [25, 29]],
    ['vec4f64', 'f32(xs[3].w)', [27, 31]],
    ['vec4f64', 'f32(length(xs[3].xy))', [24, 25, 28, 29]],
    ['vec4f64', 'f32(length(xs[3].zyx))', [26, 25, 24, 30, 29, 28]],
    ['vec4f64', 'f32(length(xs[3].www))', [27, 31]],
    ['{ a: f64, v: vec3f64 }', 'f32(xs[3].a)', [36, 37]],
    ['{ a: f64, v: vec3f64 }', 'f32(xs[3].v.z)', [42, 46]],
    ['{ n: u32, a: f64 }', 'f32(xs[3].a)', [14, 15]],
    ['{ n: u32, v: vec2f64 }', 'f32(xs[3].v.y)', [21, 23]],
  ])(
    'reads the high and the low word of each double of %s that %s names, and no other',
    (elem, value, at) => {
      expect(lanesRead(elem, value)).toEqual(at);
    },
  );

  it('reads both planes of a vector that is used whole', () => {
    const lanes = lanesRead('vec3f64', 'f32(length(xs[1]))');
    expect(lanes.sort((a, b) => a - b)).toEqual([8, 9, 10, 12, 13, 14]);
  });

  it('joins the two lanes of an integer texture from their bits', () => {
    const { result } = bothTake(
      `"use typeshade";\ndeclare const xs: storage<array<{ n: u32, a: f64 }>>;\n${FS('f32(xs[0].a), f32(xs[0].n)')}`,
    );
    const fragment = result.glsl?.fragment ?? '';
    expect(fragment).toContain('uniform usampler2D xs;');
    expect(fragment).toContain(
      'vec2(uintBitsToFloat(_sfetchU(xs, int(2u))), uintBitsToFloat(_sfetchU(xs, int(3u))))',
    );
  });

  it('declares the float texture and the parameter of its fetch highp, since lowp is the default', () => {
    const { result } = bothTake(
      `"use typeshade";\ndeclare const xs: storage<array<f64>>;\n${FS('f32(xs[0]), 0')}`,
    );
    const fragment = result.glsl?.fragment ?? '';
    expect(fragment).toContain('uniform highp sampler2D xs;');
    expect(fragment).toContain('float _sfetch(highp sampler2D t, int i) {');
    expect(fragment.replaceAll('highp sampler2D', '')).not.toMatch(/\bsampler2D\b/);
  });

  it('refuses a field with no lane, and names the fields that have one', () => {
    const S: ShaderType = { kind: 'struct', name: 'S' };
    const xs: ShaderType = { kind: 'array', elem: S };
    const at = { op: 'lit', type: { kind: 'scalar', scalar: 'u32' }, value: 0 } as const;
    const field = {
      op: 'member',
      type: { kind: 'vec', n: 2, elem: 'u32' },
      base: { op: 'index', type: S, base: varref('xs', xs), idx: at },
      field: 'ids',
    } as const;
    const mod: ModuleDecl = {
      consts: [],
      structs: [{ name: 'S', fields: [{ name: 'ids', type: field.type }] }, FsOut],
      bindings: [{ group: 0, binding: 0, name: 'xs', space: 'storage', access: 'read', type: xs }],
      funcs: [
        {
          name: 'fs',
          attrs: ['@fragment'],
          params: [],
          ret: structT('FsOut'),
          body: [
            {
              s: 'return',
              expr: {
                op: 'construct',
                type: structT('FsOut'),
                args: [{ op: 'call', type: vec4fT, fn: 'sink', args: [field] }],
              },
            },
          ],
        },
      ],
    };
    expect(() => emitGlslModule(mod, 'fragment')).toThrow(
      "glsl-es300 storage-emul: field 'ids' of storage binding 'xs' — mat / vec<u32> / nested-struct fields not supported (only scalar, f64, vecN<f32> and vecN<f64> lanes)",
    );
  });
});

describe('glsl-es300 storage emulation of one struct (OD-11)', () => {
  it('reads a field of a named struct and of a literal, one lane each', () => {
    for (const decl of [
      'type S = { a: f32, b: vec2 };\ndeclare const st: storage<S>;',
      'declare const st: storage<{ a: f32, b: vec2 }>;',
    ]) {
      const { result } = bothTake(`"use typeshade";\n${decl}\n${FS('st.a, st.b.x')}`);
      const fragment = result.glsl?.fragment ?? '';
      expect(fragment).toContain('uniform highp sampler2D st;');
      expect(fragment).toContain('_sfetch(st, int(0u))');
      expect(fragment).toContain('_sfetch(st, int(2u))');
      expect(fragment).not.toContain('st.');
    }
  });

  it('reads an integer field of a struct from an unsigned texture', () => {
    const { result } = bothTake(
      `"use typeshade";\ntype S = { n: u32, a: f32 };\ndeclare const st: storage<S>;\n${FS('f32(st.n), st.a')}`,
    );
    expect(result.glsl?.fragment).toContain('uniform usampler2D st;');
  });

  it('keeps an array of structs as it was', () => {
    const { result } = bothTake(
      `"use typeshade";\ntype S = { a: f32 };\ndeclare const st: storage<S[]>;\n${FS('st[1].a, 0')}`,
    );
    expect(result.glsl?.fragment).toContain('_sfetch(st, int(1u))');
  });

  it('refuses a whole-struct read that survives to the backend', () => {
    const S = { kind: 'struct', name: 'S' } as ShaderType;
    const mod: ModuleDecl = {
      consts: [],
      structs: [{ name: 'S', fields: [{ name: 'a', type: f32T }] }, FsOut],
      bindings: [{ group: 0, binding: 0, name: 'st', space: 'storage', access: 'read', type: S }],
      funcs: [
        {
          name: 'fs',
          attrs: ['@fragment'],
          params: [],
          ret: structT('FsOut'),
          body: [
            {
              s: 'return',
              expr: {
                op: 'construct',
                type: structT('FsOut'),
                args: [{ op: 'call', type: vec4fT, fn: 'sink', args: [varref('st', S)] }],
              },
            },
          ],
        },
      ],
    };
    expect(() => emitGlslModule(mod, 'fragment')).toThrow(
      "storage struct 'st' used without a .field access",
    );
  });
});
