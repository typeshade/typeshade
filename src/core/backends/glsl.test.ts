// Verifies: Rule 10.3 (docs/language-design.md; traced in reqs/).

import { describe, it, expect } from 'vitest';
import {
  emitGlslModule,
  emitModule,
  wgslLayout,
  UnsupportedFeatureError,
  INTRINSIC_HELPERS,
  spellIntrinsic,
  type ShaderType,
  type Expr,
  type ModuleDecl,
  type StructDecl,
  type FuncDecl,
} from 'typeshade';
import { keepHelpers } from '../testing/keep-helpers.js';
import {
  mat4x4fT,
  vec4fT,
  vec2fT,
  vec3fT,
  f32T,
  f64T,
  u32T,
  i32T,
  texture2dfT,
  texture2dArrayfT,
  texture2duT,
  texture2diT,
  texture2dArrayuT,
  texture2dArrayiT,
  samplerT,
  structT,
} from 'typeshade/core/ir';
import {
  fn,
  module as dslModule,
  f32,
  vec2,
  vec4,
  fract,
  toF32,
  toF64,
  ioStruct,
  builtin,
  location,
  resource,
  textureSample,
  textureSampleLevel,
  textureLoad,
  textureDimensions,
  textureNumLayers,
  vec2i,
  u32,
  uniformStruct,
} from 'typeshade/core/ir';

const Uniforms: StructDecl = {
  name: 'Uniforms',
  fields: [
    { name: 'mvp', type: mat4x4fT }, // std140 offset 0
    { name: 'viewport', type: vec4fT }, // 64
    { name: 'fade', type: f32T }, // 80
    { name: 'origin', type: vec3fT }, // 96 (vec3 aligns to 16 — the classic trap)
  ],
};
const VsIn: StructDecl = {
  name: 'VsIn',
  fields: [
    { name: 'pos', type: vec2fT, attr: '@location(0)' },
    { name: 'uv', type: vec2fT, attr: '@location(1)' },
  ],
};
const VsOut: StructDecl = {
  name: 'VsOut',
  fields: [
    { name: 'position', type: vec4fT, attr: '@builtin(position)' },
    { name: 'uv', type: vec2fT, attr: '@location(0)' },
  ],
};
const FsOut: StructDecl = {
  name: 'FsOut',
  fields: [{ name: 'color', type: vec4fT, attr: '@location(0)' }],
};

const param = (name: string, type: ShaderType): Expr => ({ op: 'param', type, name });
const varref = (name: string, type: ShaderType): Expr => ({ op: 'varref', type, name });
const fld = (base: Expr, field: string, type: ShaderType): Expr => ({
  op: 'member',
  type,
  base,
  field,
});
const lit = (value: number): Expr => ({ op: 'lit', type: f32T, value });
const v4 = (...args: Expr[]): Expr => ({ op: 'construct', type: vec4fT, args });

const module: ModuleDecl = {
  consts: [],
  structs: [Uniforms, VsIn, VsOut, FsOut],
  bindings: [{ group: 0, binding: 0, name: 'u', space: 'uniform', type: structT('Uniforms') }],
  funcs: [
    {
      name: 'vs',
      attrs: ['@vertex'],
      params: [{ name: 'inp', type: structT('VsIn') }],
      ret: structT('VsOut'),
      body: [
        { s: 'var', name: 'o', type: structT('VsOut') },
        {
          s: 'assign',
          target: fld(varref('o', structT('VsOut')), 'position', vec4fT),
          expr: v4(
            fld(fld(param('inp', structT('VsIn')), 'pos', vec2fT), 'x', f32T),
            fld(fld(param('inp', structT('VsIn')), 'pos', vec2fT), 'y', f32T),
            fld(varref('u', structT('Uniforms')), 'fade', f32T),
            lit(1),
          ),
        },
        {
          s: 'assign',
          target: fld(varref('o', structT('VsOut')), 'uv', vec2fT),
          expr: fld(param('inp', structT('VsIn')), 'uv', vec2fT),
        },
        { s: 'return', expr: varref('o', structT('VsOut')) },
      ],
    },
    {
      name: 'fs',
      attrs: ['@fragment'],
      params: [{ name: 'inp', type: structT('VsOut') }],
      ret: structT('FsOut'),
      body: [
        {
          s: 'return',
          expr: {
            op: 'construct',
            type: structT('FsOut'),
            args: [
              v4(
                fld(fld(param('inp', structT('VsOut')), 'uv', vec2fT), 'x', f32T),
                fld(fld(param('inp', structT('VsOut')), 'uv', vec2fT), 'y', f32T),
                lit(0),
                lit(1),
              ),
            ],
          },
        },
      ],
    },
  ],
};

describe('glsl-es300 — std140 UBO from the reflection engine', () => {
  it('emits a layout(std140) uniform block whose field order matches wgslLayout offsets', () => {
    const glsl = emitGlslModule(module, 'vertex');
    expect(glsl.startsWith('#version 300 es')).toBe(true);
    expect(glsl).toContain('precision highp float;');

    expect(glsl).toMatch(/layout\(std140\) uniform Uniforms \{[\s\S]*\} u;/);
    const block = glsl.slice(glsl.indexOf('layout(std140)'), glsl.indexOf('} u;'));
    expect(block.indexOf('mat4 mvp;')).toBeGreaterThan(-1);
    expect(block.indexOf('vec4 viewport;')).toBeGreaterThan(block.indexOf('mat4 mvp;'));
    expect(block.indexOf('float fade;')).toBeGreaterThan(block.indexOf('vec4 viewport;'));
    expect(block.indexOf('vec3 origin;')).toBeGreaterThan(block.indexOf('float fade;'));

    const L = wgslLayout(Uniforms, 'std140');
    expect(Object.fromEntries(L.fields.map((f) => [f.name, f.offset]))).toEqual({
      mvp: 0,
      viewport: 64,
      fade: 80,
      origin: 96,
    });
    expect(L.size).toBe(112);
  });

  it('does NOT re-declare a uniform struct as a plain GLSL struct (name collision)', () => {
    const glsl = emitGlslModule(module, 'vertex');
    expect(glsl).not.toContain('struct Uniforms {');
  });
});

describe('glsl-es300 — @vertex / @fragment entry-IO lowering', () => {
  it('flattens vertex @location inputs to `layout(location) in` attributes and the return to plain `out` varyings', () => {
    const vs = emitGlslModule(module, 'vertex');
    expect(vs).toMatch(/layout\(location = 0\) in vec2 a_pos;/);
    expect(vs).toMatch(/layout\(location = 1\) in vec2 a_uv;/);
    expect(vs).toMatch(/^out vec2 uv;$/m);
    expect(vs).not.toMatch(/layout\(location = \d+\) out/);
    expect(vs).toMatch(/^ {2}gl_Position = vec4\(a_pos\.x, a_pos\.y, u\.fade, 1\.0\);$/m);
    expect(vs).toMatch(/^ {2}uv = a_uv;$/m);
    expect(vs).not.toMatch(/out vec4 position;/);
    expect(vs).not.toContain('_impl');
    expect((vs.match(/void main\(\) \{/g) ?? []).length).toBe(1);
    expect(vs).not.toContain('_out');
  });

  it('maps a readable @builtin(position) fragment input to gl_FragCoord (not gl_Position)', () => {
    const readsPos: ModuleDecl = {
      ...module,
      funcs: module.funcs.map((fn) =>
        fn.name !== 'fs'
          ? fn
          : {
              ...fn,
              body: [
                {
                  s: 'return',
                  expr: {
                    op: 'construct',
                    type: structT('FsOut'),
                    args: [fld(param('inp', structT('VsOut')), 'position', vec4fT)],
                  },
                },
              ],
            },
      ),
    };
    const fs = emitGlslModule(readsPos, 'fragment');
    expect(fs).toContain('color = gl_FragCoord;');
    expect(fs).not.toContain('gl_Position');
    const fsShared = emitGlslModule(module, 'fragment');
    expect(fsShared).toMatch(/^in vec2 uv;$/m);
    expect(fsShared).toMatch(/layout\(location = 0\) out vec4 color;/);
    expect(fsShared).toContain('color = vec4(uv.x, uv.y, 0.0, 1.0);');
    expect((fsShared.match(/void main\(\) \{/g) ?? []).length).toBe(1);
  });

  it('no WGSL lexemes leak (no `fn`, no `@`, no `let`, no `<f32>`)', () => {
    for (const stage of ['vertex', 'fragment'] as const) {
      const glsl = emitGlslModule(module, stage);
      expect(glsl).not.toMatch(/\bfn\b/);
      expect(glsl).not.toContain('@');
      expect(glsl).not.toContain('let ');
      expect(glsl).not.toContain('<f32>');
    }
  });

  it('emits exactly one main() per stage (GLSL ES is single-entry per compilation unit)', () => {
    expect((emitGlslModule(module, 'vertex').match(/void main\(\)/g) ?? []).length).toBe(1);
    expect((emitGlslModule(module, 'fragment').match(/void main\(\)/g) ?? []).length).toBe(1);
    expect((emitGlslModule(module).match(/void main\(\)/g) ?? []).length).toBe(2);
  });
});

describe('glsl-es300 — reserved-word identifier sanitisation', () => {
  const ReservedIn: StructDecl = {
    name: 'ReservedIn',
    fields: [{ name: 'uv', type: vec2fT, attr: '@location(0)' }],
  };
  const keepWhole = (): FuncDecl => ({
    name: 'keep_whole',
    params: [{ name: 'v', type: structT('ReservedIn') }],
    ret: f32T,
    body: [
      {
        s: 'return',
        expr: fld(fld(param('v', structT('ReservedIn')), 'uv', vec2fT), 'x', f32T),
      },
    ],
  });
  const reservedMod: ModuleDecl = {
    consts: [],
    structs: [ReservedIn, FsOut],
    bindings: [],
    funcs: [
      { ...keepWhole(), opaque: true },
      {
        name: 'fs',
        attrs: ['@fragment'],
        params: [{ name: 'input', type: structT('ReservedIn') }], // `input` is GLSL-reserved
        ret: structT('FsOut'),
        body: [
          {
            s: 'let',
            name: 'sample',
            expr: {
              op: 'call',
              fn: 'keep_whole',
              args: [param('input', structT('ReservedIn'))],
              type: f32T,
            },
          },
          {
            s: 'return',
            expr: {
              op: 'construct',
              type: structT('FsOut'),
              args: [v4(varref('sample', f32T), lit(0), lit(0), lit(1))],
            },
          },
        ],
      },
    ],
  };

  it('renames a reserved-word entry param + every reference consistently', () => {
    const fs = emitGlslModule(reservedMod, 'fragment');
    expect(fs).toMatch(/\binput_\b/);
    expect(fs).not.toMatch(/\binput\b(?!_)/);
    expect(fs).toContain('ReservedIn input_;');
    expect(fs).toContain('keep_whole(input_)');
  });

  it('renames a reserved-word local var (`sample`) consistently', () => {
    const fs = emitGlslModule(reservedMod, 'fragment');
    expect(fs).toMatch(/\bsample_\b/);
    expect(fs).not.toMatch(/\bsample\b(?!_)/);
  });

  it('does NOT touch struct field names (the std140 / varying-linkage contract)', () => {
    const fs = emitGlslModule(reservedMod, 'fragment');
    expect(fs).toMatch(/\.uv\b/);
  });

  it('every sampler type the backend can DECLARE is also a reserved word', () => {
    const spellingOf = (type: ShaderType): string | undefined =>
      emitGlslModule({
        consts: [],
        structs: [],
        bindings: [{ group: 0, binding: 0, name: 'probe_tex', space: 'uniform', type }],
        funcs: [],
      }).match(/uniform (\w+) probe_tex;/)?.[1];
    const paramNamed = (name: string): ModuleDecl => ({
      consts: [],
      structs: [ReservedIn, FsOut],
      bindings: [],
      funcs: [
        { ...keepWhole(), opaque: true },
        {
          name: 'fs',
          attrs: ['@fragment'],
          params: [{ name, type: structT('ReservedIn') }],
          ret: structT('FsOut'),
          body: [
            {
              s: 'return',
              expr: {
                op: 'construct',
                type: structT('FsOut'),
                args: [
                  v4(
                    {
                      op: 'call',
                      fn: 'keep_whole',
                      args: [param(name, structT('ReservedIn'))],
                      type: f32T,
                    },
                    lit(0),
                    lit(0),
                    lit(1),
                  ),
                ],
              },
            },
          ],
        },
      ],
    });

    for (const type of [
      texture2dfT,
      texture2dArrayfT,
      texture2duT,
      texture2diT,
      texture2dArrayuT,
      texture2dArrayiT,
    ] as const) {
      const spelling = spellingOf(type);
      expect(spelling, `no 'uniform <type> probe_tex;' declaration emitted`).toBeTruthy();
      const collide = emitGlslModule(paramNamed(spelling!), 'fragment');
      expect(collide, `'${spelling}' is declarable as a type but is not in GLSL_RESERVED`).toMatch(
        new RegExp(`\\b${spelling}_\\b`),
      );
      expect(collide).not.toMatch(new RegExp(`\\b${spelling}\\b(?!_)`));
    }
  });
});

describe('glsl-es300 — GLSL ES integer rules (u32 switch labels, flat varyings)', () => {
  it('a u32 switch emits u-suffixed case labels (label type must match the scrutinee)', () => {
    const mod: ModuleDecl = {
      consts: [],
      structs: [],
      bindings: [],
      funcs: [
        {
          name: 'pick',
          params: [{ name: 'k', type: u32T }],
          ret: f32T,
          body: [
            { s: 'var', name: 'o', type: f32T, init: lit(0) },
            {
              s: 'switch',
              scrut: { op: 'param', type: u32T, name: 'k' },
              cases: [
                {
                  values: [1],
                  body: [
                    { s: 'assign', target: { op: 'varref', type: f32T, name: 'o' }, expr: lit(1) },
                  ],
                },
              ],
              defaultBody: [],
            },
            { s: 'return', expr: { op: 'varref', type: f32T, name: 'o' } },
          ],
        },
      ],
    };
    const glsl = emitGlslModule(mod);
    expect(glsl).toMatch(/switch \(k\)/);
    expect(glsl).toMatch(/case 1u:/);
    expect(glsl).not.toMatch(/case 1:/);
  });

  it('an integer inter-stage varying is `flat` (vertex-OUT + fragment-IN), an int vertex attribute is NOT', () => {
    const IntIn: StructDecl = {
      name: 'IntIn',
      fields: [{ name: 'idx', type: u32T, attr: '@location(0)' }],
    };
    const IntOut: StructDecl = {
      name: 'IntOut',
      fields: [
        { name: 'position', type: vec4fT, attr: '@builtin(position)' },
        { name: 'tag', type: u32T, attr: '@location(0)' },
      ],
    };
    const vmod: ModuleDecl = {
      consts: [],
      structs: [IntIn, IntOut],
      bindings: [],
      funcs: [
        {
          name: 'vs',
          attrs: ['@vertex'],
          params: [{ name: 'inp', type: structT('IntIn') }],
          ret: structT('IntOut'),
          body: [
            { s: 'var', name: 'o', type: structT('IntOut') },
            {
              s: 'assign',
              target: fld(varref('o', structT('IntOut')), 'position', vec4fT),
              expr: v4(lit(0), lit(0), lit(0), lit(1)),
            },
            {
              s: 'assign',
              target: fld(varref('o', structT('IntOut')), 'tag', u32T),
              expr: fld(param('inp', structT('IntIn')), 'idx', u32T),
            },
            { s: 'return', expr: varref('o', structT('IntOut')) },
          ],
        },
      ],
    };
    const vs = emitGlslModule(vmod, 'vertex');
    expect(vs).toMatch(/flat out uint tag;/);
    expect(vs).toMatch(/layout\(location = 0\) in uint a_idx;/);
    expect(vs).not.toMatch(/flat (?:layout|in)/);
  });
});

describe('glsl-es300 — storage → data-texture emulation (default-on)', () => {
  const arrF32 = { kind: 'array', elem: f32T } as ShaderType;
  const storageMod: ModuleDecl = {
    consts: [],
    structs: [FsOut],
    bindings: [
      { group: 0, binding: 0, name: 'data', space: 'storage', access: 'read', type: arrF32 },
    ],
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
              args: [
                v4(
                  {
                    op: 'index',
                    type: f32T,
                    base: varref('data', arrF32),
                    idx: { op: 'lit', type: u32T, value: 2 },
                  },
                  lit(0),
                  lit(0),
                  lit(1),
                ),
              ],
            },
          },
        ],
      },
    ],
  };

  it('the storage lowering turns a storage array<f32> into a sampler2D + texelFetch (no SSBO)', () => {
    const fs = emitGlslModule(storageMod, 'fragment');
    expect(fs).toContain('uniform sampler2D data;');
    expect(fs).toContain(
      'float _sfetch(sampler2D t, int i) {\n  int w = textureSize(t, 0).x;\n  return texelFetch(t, ivec2(i % w, i / w), 0).r;\n}',
    );
    expect(fs).toMatch(/_sfetch\(data, /);
    expect(fs).not.toContain('data[');
  });

  it('a storage module emits by DEFAULT (no opts) and spells the data-texture fetch', () => {
    expect(() => emitGlslModule(storageMod, 'fragment')).not.toThrow();
    const fs = emitGlslModule(storageMod, 'fragment');
    expect(fs).toContain('uniform sampler2D data;');
    expect(fs).toContain('_sfetch(data,');
  });

  it('the storage lowering turns a storage array<vec4f> into 4 texelFetch lanes + a vec4 ctor', () => {
    const arrVec4 = { kind: 'array', elem: vec4fT } as ShaderType;
    const vecMod: ModuleDecl = {
      consts: [],
      structs: [FsOut],
      bindings: [
        { group: 0, binding: 0, name: 'tint', space: 'storage', access: 'read', type: arrVec4 },
      ],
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
                args: [
                  {
                    op: 'index',
                    type: vec4fT,
                    base: varref('tint', arrVec4),
                    idx: { op: 'lit', type: u32T, value: 3 },
                  },
                ],
              },
            },
          ],
        },
      ],
    };
    const fs = emitGlslModule(vecMod, 'fragment');
    expect(fs).toContain('uniform sampler2D tint;');
    expect(fs).toMatch(/vec4\(/);
    const fetches = fs.match(/_sfetch\(tint,/g) ?? [];
    expect(fetches.length).toBe(4);
    expect(fs).not.toContain('tint[');
  });

  const residualMod = (
    binding: ModuleDecl['bindings'][number],
    structs: StructDecl[] = [],
    body: ModuleDecl['funcs'][number]['body'] = [],
  ): ModuleDecl => ({
    consts: [],
    structs: [FsOut, ...structs],
    bindings: [binding],
    funcs: [
      {
        name: 'fs',
        attrs: ['@fragment'],
        params: [],
        ret: structT('FsOut'),
        body: [
          ...body,
          {
            s: 'return',
            expr: {
              op: 'construct',
              type: structT('FsOut'),
              args: [v4(lit(0), lit(0), lit(0), lit(1))],
            },
          },
        ],
      },
    ],
  });
  const storageOf = (name: string, type: ShaderType): ModuleDecl['bindings'][number] => ({
    group: 0,
    binding: 0,
    name,
    space: 'storage',
    access: 'read',
    type,
  });

  it('a NON-ARRAY storage binding still fails closed (named, with the supported shapes)', () => {
    const Blob: StructDecl = { name: 'Blob', fields: [{ name: 'a', type: vec2fT }] };
    const m = residualMod(storageOf('blob', structT('Blob')), [Blob]);
    expect(() => emitGlslModule(m, 'fragment')).toThrow(UnsupportedFeatureError);
    expect(() => emitGlslModule(m, 'fragment')).toThrow(/'blob'[\s\S]*array<f32>/);
  });

  const intStorageMod = (name: string, elem: ShaderType): ModuleDecl => {
    const arrT = { kind: 'array', elem } as ShaderType;
    const read: Expr = {
      op: 'index',
      type: elem,
      base: { op: 'varref', type: arrT, name },
      idx: { op: 'lit', type: u32T, value: 3 },
    };
    return {
      consts: [],
      structs: [FsOut],
      bindings: [storageOf(name, arrT)],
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
                args: [
                  v4({ op: 'call', type: f32T, fn: 'f32', args: [read] }, lit(0), lit(0), lit(1)),
                ],
              },
            },
          ],
        },
      ],
    };
  };

  it('a top-level array<u32> lowers to a usampler2D data texture (X-GIS #1703)', () => {
    const fs = emitGlslModule(intStorageMod('idx_data', u32T), 'fragment');
    expect(fs).toContain('uniform usampler2D idx_data;');
    expect(fs).toContain('precision highp usampler2D;');
    expect(fs).toContain('uint _sfetchU(usampler2D t, int i) {');
    expect(fs).toContain('return texelFetch(t, ivec2(i % w, i / w), 0).r;');
    expect(fs).toMatch(/_sfetchU\(idx_data, /);
    expect(fs).not.toContain('float _sfetch(sampler2D');
    expect(fs).not.toContain('idx_data[');
    expect(fs).not.toContain('uniform sampler2D idx_data;');
    expect(fs).not.toContain('floatBitsToUint');
  });

  it('a top-level array<i32> lowers to an isampler2D data texture (X-GIS #1703)', () => {
    const fs = emitGlslModule(intStorageMod('sign_data', i32T), 'fragment');
    expect(fs).toContain('uniform isampler2D sign_data;');
    expect(fs).toContain('precision highp isampler2D;');
    expect(fs).toContain('int _sfetchI(isampler2D t, int i) {');
    expect(fs).toContain('_sfetchI(sign_data,');
    expect(fs).not.toContain('uniform sampler2D sign_data;');
  });

  const intVecStorageMod = (name: string, elem: 'u32' | 'i32', n: 2 | 3 | 4): ModuleDecl => {
    const vecT = { kind: 'vec', n, elem } as ShaderType;
    const scalarT = elem === 'u32' ? u32T : i32T;
    const arrT = { kind: 'array', elem: vecT } as ShaderType;
    const read: Expr = {
      op: 'member',
      type: scalarT,
      field: 'y',
      base: {
        op: 'index',
        type: vecT,
        base: { op: 'varref', type: arrT, name },
        idx: { op: 'lit', type: u32T, value: 3 },
      },
    };
    return {
      consts: [],
      structs: [FsOut],
      bindings: [storageOf(name, arrT)],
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
                args: [
                  v4({ op: 'call', type: f32T, fn: 'f32', args: [read] }, lit(0), lit(0), lit(1)),
                ],
              },
            },
          ],
        },
      ],
    };
  };

  it.each([
    ['u32', 2, 'uvec2', 'usampler2D', '_sfetchU', 2],
    ['u32', 3, 'uvec3', 'usampler2D', '_sfetchU', 4],
    ['u32', 4, 'uvec4', 'usampler2D', '_sfetchU', 4],
    ['i32', 4, 'ivec4', 'isampler2D', '_sfetchI', 4],
  ] as const)(
    'a top-level array<vec%s<%s>> reads its std430 lanes from a typed data texture (#484)',
    (elem, n, ctor, sampler, helper, stride) => {
      const fs = emitGlslModule(intVecStorageMod('words', elem, n), 'fragment');
      expect(fs).toContain(`uniform ${sampler} words;`);
      expect(fs).toContain(`precision highp ${sampler};`);
      const lanes = Array.from(
        { length: n },
        (_, k) => `${helper}(words, int(${3 * stride + k}u))`,
      );
      expect(fs).toContain(`${ctor}(${lanes.join(', ')})`);
      expect(fs).not.toContain('uniform sampler2D words;');
      expect(fs).not.toContain('floatBitsToUint');
      expect(fs).not.toContain('intBitsToFloat');
    },
  );

  it('an UNSUPPORTED element still fails closed, and the message now lists the integer shapes', () => {
    const arrBool = { kind: 'array', elem: { kind: 'scalar', scalar: 'bool' } } as ShaderType;
    const m = residualMod(storageOf('flag_data', arrBool));
    expect(() => emitGlslModule(m, 'fragment')).toThrow(UnsupportedFeatureError);
    expect(() => emitGlslModule(m, 'fragment')).toThrow(/'flag_data'[\s\S]*array<u32>, array<i32>/);
    expect(() => emitGlslModule(m, 'fragment')).toThrow(/array<vecN<u32>>, array<vecN<i32>>/);
  });

  it('an i32 struct field reads from the R32UI texture (change 0046)', () => {
    const Flagged: StructDecl = {
      name: 'Flagged',
      fields: [
        { name: 'w', type: f32T },
        { name: 'flag', type: i32T },
      ],
    };
    const arrFlagged = { kind: 'array', elem: structT('Flagged') } as ShaderType;
    const m = residualMod(
      storageOf('flags', arrFlagged),
      [Flagged],
      [
        {
          s: 'let',
          name: 'f',
          expr: {
            op: 'member',
            type: i32T,
            base: {
              op: 'index',
              type: structT('Flagged'),
              base: varref('flags', arrFlagged),
              idx: { op: 'lit', type: u32T, value: 0 },
            },
            field: 'flag',
          },
        },
      ],
    );
    const fs = emitGlslModule(m, 'fragment');
    expect(fs).not.toContain('uniform sampler2D flags;');
  });

  it('a whole-struct element read (no .field) still fails closed, naming the binding', () => {
    const Seg: StructDecl = { name: 'Seg', fields: [{ name: 'a', type: vec2fT }] };
    const arrSeg = { kind: 'array', elem: structT('Seg') } as ShaderType;
    const m = residualMod(
      storageOf('segs', arrSeg),
      [Seg],
      [
        {
          s: 'var',
          name: 'e',
          type: structT('Seg'),
          init: {
            op: 'index',
            type: structT('Seg'),
            base: varref('segs', arrSeg),
            idx: { op: 'lit', type: u32T, value: 0 },
          },
        },
        {
          s: 'assign',
          target: { op: 'member', type: vec2fT, base: varref('e', structT('Seg')), field: 'a' },
          expr: { op: 'construct', type: vec2fT, args: [{ op: 'lit', type: f32T, value: 0 }] },
        },
      ],
    );
    expect(() => emitGlslModule(m, 'fragment')).toThrow(UnsupportedFeatureError);
    expect(() => emitGlslModule(m, 'fragment')).toThrow(/'segs\[i\]'/);
  });

  it('a mat / vec<u32> struct field fails closed ON ACCESS, naming the field', () => {
    const Motion: StructDecl = {
      name: 'Motion',
      fields: [
        { name: 'w', type: f32T },
        { name: 'vel', type: { kind: 'vec', elem: 'u32', n: 2 } as ShaderType },
      ],
    };
    const arrMotion = { kind: 'array', elem: structT('Motion') } as ShaderType;
    const m = residualMod(
      storageOf('motions', arrMotion),
      [Motion],
      [
        {
          s: 'let',
          name: 'v',
          expr: {
            op: 'member',
            type: { kind: 'vec', elem: 'u32', n: 2 } as ShaderType,
            base: {
              op: 'index',
              type: structT('Motion'),
              base: varref('motions', arrMotion),
              idx: { op: 'lit', type: u32T, value: 0 },
            },
            field: 'vel',
          },
        },
      ],
    );
    expect(() => emitGlslModule(m, 'fragment')).toThrow(UnsupportedFeatureError);
    expect(() => emitGlslModule(m, 'fragment')).toThrow(/'vel'[\s\S]*not supported/);
  });

  it('a mat / vec<u32> struct field that no body reads does not fail closed', () => {
    const Motion: StructDecl = {
      name: 'Motion',
      fields: [
        { name: 'w', type: f32T },
        { name: 'vel', type: { kind: 'vec', elem: 'u32', n: 2 } as ShaderType },
      ],
    };
    const arrMotion = { kind: 'array', elem: structT('Motion') } as ShaderType;
    const m = residualMod(storageOf('motions', arrMotion), [Motion]);
    expect(() => emitGlslModule(m, 'fragment')).not.toThrow();
  });

  it('a read_write storage binding fails closed at declaration (the emulation is gather-only)', () => {
    const arr = { kind: 'array', elem: f32T } as ShaderType;
    const m = residualMod(
      { ...storageOf('accum', arr), access: 'read_write' },
      [],
      [
        {
          s: 'assign',
          target: {
            op: 'index',
            type: f32T,
            base: varref('accum', arr),
            idx: { op: 'lit', type: u32T, value: 0 },
          },
          expr: { op: 'lit', type: f32T, value: 1 },
        },
      ],
    );
    expect(() => emitGlslModule(m, 'fragment')).toThrow(UnsupportedFeatureError);
    expect(() => emitGlslModule(m, 'fragment')).toThrow(/'accum'[\s\S]*read-only \(gather\)/);
  });

  it('a @compute module without {emulateCompute} keeps the compute caps error (not a storage-shape one)', () => {
    const m: ModuleDecl = {
      consts: [],
      structs: [],
      bindings: [
        {
          ...storageOf('out_color', { kind: 'array', elem: u32T } as ShaderType),
          access: 'read_write',
        },
      ],
      funcs: [
        {
          name: 'paint',
          params: [
            {
              name: 'gid',
              type: { kind: 'vec', elem: 'u32', n: 3 } as ShaderType,
              builtin: 'global_invocation_id',
            },
          ],
          ret: { kind: 'void' } as ShaderType,
          attrs: ['@compute', '@workgroup_size(64)'],
          body: [{ s: 'return' }],
        },
      ],
    };
    expect(() => emitGlslModule(m, 'fragment')).toThrow(/missing capabilities:[\s\S]*compute/);
  });
});

describe('glsl-es300 — storage fetch spells a helper call (X-GIS #1878)', () => {
  const arrOf = (elem: ShaderType): ShaderType => ({ kind: 'array', elem }) as ShaderType;
  const storageOf = (name: string, type: ShaderType): ModuleDecl['bindings'][number] => ({
    group: 0,
    binding: 0,
    name,
    space: 'storage',
    access: 'read',
    type,
  });
  const readMod = (
    reads: readonly { name: string; elem: ShaderType; idx: Expr }[],
  ): ModuleDecl => ({
    consts: [],
    structs: [FsOut],
    bindings: reads.map((r, i) => ({ ...storageOf(r.name, arrOf(r.elem)), binding: i })),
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
              args: [
                v4(
                  reads
                    .map((r): Expr => ({
                      op: 'call',
                      type: f32T,
                      fn: 'f32',
                      args: [
                        {
                          op: 'index',
                          type: r.elem,
                          base: varref(r.name, arrOf(r.elem)),
                          idx: r.idx,
                        },
                      ],
                    }))
                    .reduce((a, b): Expr => ({ op: 'binop', type: f32T, bop: '+', a, b })),
                  lit(0),
                  lit(0),
                  lit(1),
                ),
              ],
            },
          },
        ],
      },
    ],
  });
  const u32lit = (value: number): Expr => ({ op: 'lit', type: u32T, value });

  it('emits NO helper when nothing fetches — the definition follows the CALLS, not the target', () => {
    const fs = emitGlslModule(
      {
        consts: [],
        structs: [FsOut],
        bindings: [],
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
                  args: [v4(lit(1), lit(0), lit(0), lit(1))],
                },
              },
            ],
          },
        ],
      },
      'fragment',
    );
    expect(fs).not.toContain('_sfetch');
    expect(fs).not.toContain('textureSize');
  });

  it('emits only the sampler types actually fetched', () => {
    const fs = emitGlslModule(
      readMod([
        { name: 'data', elem: f32T, idx: u32lit(2) },
        { name: 'idx_data', elem: u32T, idx: u32lit(3) },
      ]),
      'fragment',
    );
    expect(fs).toContain('float _sfetch(sampler2D t, int i) {');
    expect(fs).toContain('uint _sfetchU(usampler2D t, int i) {');
    expect(fs).not.toContain('_sfetchI');
  });

  it('defines every helper it calls', () => {
    const fs = emitGlslModule(
      readMod([
        { name: 'data', elem: f32T, idx: u32lit(2) },
        { name: 'idx_data', elem: u32T, idx: u32lit(3) },
        { name: 'sign_data', elem: i32T, idx: u32lit(4) },
      ]),
      'fragment',
    );
    const called = new Set([...fs.matchAll(/(?<![\w])(_sfetch[A-Z]?)\(/g)].map((m) => m[1]!));
    const defined = new Set([...fs.matchAll(/^\w+ (_sfetch[A-Z]?)\(/gm)].map((m) => m[1]!));
    expect(called.size).toBe(3);
    expect([...called].sort()).toEqual([...defined].sort());
  });

  it('binds the texture width ONCE per helper, not twice per fetch site', () => {
    const idx: Expr = {
      op: 'binop',
      type: u32T,
      bop: '*',
      a: u32lit(7),
      b: u32lit(11),
    };
    const fs = emitGlslModule(
      readMod([
        { name: 'data', elem: f32T, idx },
        { name: 'more', elem: f32T, idx },
        { name: 'yet', elem: f32T, idx },
      ]),
      'fragment',
    );
    expect([...fs.matchAll(/textureSize/g)]).toHaveLength(1);
    expect([...fs.matchAll(/_sfetch\(/g)]).toHaveLength(4);
  });

  it('casts the index AT THE CALL, so a non-integer index still compiles', () => {
    const fs = emitGlslModule(
      readMod([
        {
          name: 'data',
          elem: f32T,
          idx: { op: 'binop', type: f32T, bop: '*', a: lit(3), b: lit(2) },
        },
      ]),
      'fragment',
    );
    expect(fs).toContain('float _sfetch(sampler2D t, int i) {');
    expect(fs).toMatch(/_sfetch\(data, int\(/);
  });

  it('the table\u2019s `fn` is the name the spelling actually calls', () => {
    for (const [id, h] of Object.entries(INTRINSIC_HELPERS)) {
      expect(spellIntrinsic('glsl', id, ['t', 'i'])).toBe(`${h.fn}(t, int(i))`);
      expect(h.def).toContain(`${h.fn}(`);
    }
  });
});

describe('glsl-es300 — fail-closed on out-of-scope features', () => {
  it('an unmapped builtin fails closed rather than emitting a bad gl_* name', () => {
    const badOut: StructDecl = {
      name: 'BadOut',
      fields: [{ name: 'p', type: vec4fT, attr: '@builtin(sample_index)' }],
    };
    const badMod: ModuleDecl = {
      consts: [],
      structs: [badOut],
      bindings: [],
      funcs: [
        {
          name: 'vs',
          attrs: ['@vertex'],
          params: [],
          ret: structT('BadOut'),
          body: [
            {
              s: 'return',
              expr: {
                op: 'construct',
                type: structT('BadOut'),
                args: [v4(lit(0), lit(0), lit(0), lit(1))],
              },
            },
          ],
        },
      ],
    };
    expect(() => emitGlslModule(badMod, 'vertex')).toThrow(UnsupportedFeatureError);
  });

  it('@builtin(point_size) fails closed here too, with the gl_* mapping message', () => {
    const PointOut = ioStruct('PointOut', {
      clip_pos: builtin('position', vec4fT),
      // @ts-expect-error — Why: 'point_size' is not a WgslBuiltinName, and this test pins the emit-time rejection.
      psize: builtin('point_size', f32T),
    });
    const pointMod = dslModule({
      funcs: [
        fn(
          'vs_point',
          {},
          () => PointOut.construct({ clip_pos: vec4(0, 0, 0, 1), psize: f32(4) }),
          { stage: 'vertex' },
        ),
      ],
      uses: [PointOut],
    });
    expect(() => emitGlslModule(pointMod, 'vertex')).toThrow(UnsupportedFeatureError);
    expect(() => emitGlslModule(pointMod, 'vertex')).toThrow(
      /unsupported output @builtin\(point_size\)/,
    );
  });
});

describe('glsl-es300 — per-stage emit scope (stage reachability)', () => {
  const U = uniformStruct(
    'ScopeU',
    { group: 0, binding: 0, as: 'su' },
    {
      origin: f64T,
      span: f32T,
    },
  );
  const SvOut = ioStruct('ScopeVsOut', {
    pos: builtin('position', vec4fT),
    uv: location(0, vec2fT),
  });
  const vsScope = fn(
    'vs_scope',
    {},
    () => SvOut.construct({ pos: vec4(0.0, 0.0, 0.0, 1.0), uv: vec2(0.0, 0.0) }),
    { stage: 'vertex' },
  );
  const fsScope = fn(
    'fs_scope',
    { vo: SvOut },
    (p) => {
      const v = toF32(fract(U.field.origin.add(toF64(p.vo.uv.x.mul(U.field.span)))));
      return vec4(v, v, v, 1.0);
    },
    { stage: 'fragment', retAttr: '@location(0)' },
  );
  const scopeMod = dslModule({ funcs: [vsScope, fsScope], uses: [U, SvOut] });

  it('vertex GLSL carries NO fragment-only machinery (df64 helpers, _fp64 guard, UBO)', () => {
    const vs = emitGlslModule(scopeMod, 'vertex');
    expect(vs).not.toContain('df64_');
    expect(vs).not.toContain('_fp64');
    expect(vs).not.toContain('ScopeU');
  });

  it('fragment GLSL still carries the df64 helpers, the _fp64 guard, and the UBO', () => {
    const fs = emitGlslModule(scopeMod, 'fragment');
    expect(fs).toContain('df64_add(');
    expect(fs).toContain('uniform highp sampler2D _fp64;');
    expect(fs).toMatch(/layout\(std140\) uniform ScopeU \{[\s\S]*\} su;/);
  });

  it('a helper reached by BOTH stages stays in both; a fragment-only helper stays out of vertex', () => {
    const half = fn('scope_half', { x: f32T }, (p) => p.x.mul(0.5));
    const fragOnly = fn('scope_frag_only', { x: f32T }, (p) => p.x.add(1.0));
    const vs = fn(
      'vs_shared',
      {},
      () => SvOut.construct({ pos: vec4(0.0, 0.0, 0.0, 1.0), uv: vec2(half(1.0), 0.0) }),
      { stage: 'vertex' },
    );
    const fs = fn(
      'fs_shared',
      { vo: SvOut },
      (p) => vec4(half(p.vo.uv.x), fragOnly(p.vo.uv.y), 0.0, 1.0),
      { stage: 'fragment', retAttr: '@location(0)' },
    );
    const m = dslModule({ funcs: [vs, fs], uses: [SvOut] });
    const vsG = keepHelpers(emitGlslModule)(m, 'vertex');
    const fsG = keepHelpers(emitGlslModule)(m, 'fragment');
    expect(vsG).toContain('scope_half');
    expect(vsG).not.toContain('scope_frag_only');
    expect(fsG).toContain('scope_half');
    expect(fsG).toContain('scope_frag_only');
  });
});

describe('glsl-es300 / wgsl — textureSampleLevel explicit-LOD sample', () => {
  const LodOut = ioStruct('LodOut', { pos: builtin('position', vec4fT), uv: location(0, vec2fT) });
  const lodTex = resource('lod_tex', texture2dfT, { group: 0, binding: 0 });
  const lodSmp = resource('lod_smp', samplerT, { group: 0, binding: 1 });
  const lodVs = fn(
    'lod_vs',
    { uv: location(0, vec2fT) },
    ({ uv }) => {
      const o = LodOut.var('out');
      o.pos.assign(vec4(uv.x, uv.y, textureSampleLevel(lodTex.node, lodSmp.node, uv, 1).x, 1));
      o.uv.assign(uv);
      return o;
    },
    { stage: 'vertex' },
  );
  const lodFs = fn(
    'lod_fs',
    { inp: LodOut },
    ({ inp }) => textureSampleLevel(lodTex.node, lodSmp.node, inp.uv, 1),
    { stage: 'fragment', retAttr: location(0, vec4fT) },
  );
  const lodMod = dslModule({ uses: [LodOut, lodTex, lodSmp], funcs: [lodVs, lodFs] });

  it('WGSL keeps the sampler argument and the sampler binding', () => {
    const w = emitModule(lodMod);
    expect(w).toContain('textureSampleLevel(lod_tex, lod_smp, uv, 1.0)');
    expect(w).toContain('textureSampleLevel(lod_tex, lod_smp, inp.uv, 1.0)');
    expect(w).toContain('var lod_smp: sampler;');
  });

  it('GLSL spells textureLod with NO sampler arg and drops the standalone sampler binding', () => {
    const fsG = emitGlslModule(lodMod, 'fragment');
    expect(fsG).toContain('textureLod(lod_tex, uv, 1.0)');
    expect(fsG).toContain('uniform sampler2D lod_tex;');
    expect(fsG).not.toContain('lod_smp');
  });

  it('the VERTEX stage emits the same explicit-LOD sample (no derivatives needed)', () => {
    const vsG = emitGlslModule(lodMod, 'vertex');
    expect(vsG).toMatch(/textureLod\(lod_tex, \w+, 1\.0\)/);
    expect(vsG).toContain('uniform sampler2D lod_tex;');
    expect(vsG).not.toContain('lod_smp');
  });
});

describe('glsl-es300 / wgsl — 2d-array texture reads (X-GIS #1651)', () => {
  const ArrOut = ioStruct('ArrOut', { pos: builtin('position', vec4fT), uv: location(0, vec2fT) });
  const arrTex = resource('arr_tex', texture2dArrayfT, { group: 0, binding: 0 });
  const arrSmp = resource('arr_smp', samplerT, { group: 0, binding: 1 });
  const arrVs = fn(
    'arr_vs',
    { uv: location(0, vec2fT) },
    ({ uv }) => {
      const o = ArrOut.var('out');
      o.pos.assign(vec4(uv.x, uv.y, textureSampleLevel(arrTex.node, arrSmp.node, uv, 1, 0).x, 1));
      o.uv.assign(uv);
      return o;
    },
    { stage: 'vertex' },
  );
  const arrFs = fn(
    'arr_fs',
    { inp: ArrOut },
    ({ inp }) => textureSample(arrTex.node, arrSmp.node, inp.uv, 1),
    { stage: 'fragment', retAttr: location(0, vec4fT) },
  );
  const arrMod = dslModule({ uses: [ArrOut, arrTex, arrSmp], funcs: [arrVs, arrFs] });

  const plainVs = fn(
    'arr_plain_vs',
    { uv: location(0, vec2fT) },
    ({ uv }) => {
      const o = ArrOut.var('out');
      o.pos.assign(vec4(uv.x, uv.y, 0, 1));
      o.uv.assign(uv);
      return o;
    },
    { stage: 'vertex' },
  );
  const tex2d = resource('prec_tex', texture2dfT, { group: 0, binding: 0 });
  const smp2d = resource('prec_smp', samplerT, { group: 0, binding: 1 });
  const fs2d = fn(
    'prec_fs',
    { inp: ArrOut },
    ({ inp }) => textureSample(tex2d.node, smp2d.node, inp.uv),
    { stage: 'fragment', retAttr: location(0, vec4fT) },
  );

  it('WGSL spells the array type + keeps the layer as its own argument', () => {
    const w = emitModule(arrMod);
    expect(w).toContain('var arr_tex: texture_2d_array<f32>;');
    expect(w).toContain('textureSample(arr_tex, arr_smp, inp.uv, 1)');
    expect(w).toContain('textureSampleLevel(arr_tex, arr_smp, uv, 1, 0.0)');
  });

  it('declares `precision highp sampler2DArray;` — and ONLY when the stage has one', () => {
    expect(emitGlslModule(arrMod, 'fragment')).toContain('precision highp sampler2DArray;');
    expect(emitGlslModule(arrMod, 'vertex')).toContain('precision highp sampler2DArray;');
    const plainMod = dslModule({ uses: [ArrOut, tex2d, smp2d], funcs: [plainVs, fs2d] });
    const plainFsG = emitGlslModule(plainMod, 'fragment');
    expect(plainFsG).toContain('uniform sampler2D prec_tex;');
    expect(plainFsG).not.toContain('sampler2DArray');
  });

  it('the precision line is PER-STAGE: array reaching only the fragment stage keeps the vertex header clean', () => {
    const m = dslModule({ uses: [ArrOut, arrTex, arrSmp], funcs: [plainVs, arrFs] });
    expect(emitGlslModule(m, 'fragment')).toContain('precision highp sampler2DArray;');
    const vsG = emitGlslModule(m, 'vertex');
    expect(vsG).not.toContain('sampler2DArray');
    expect(vsG).not.toContain('arr_tex');
  });

  it('GLSL declares a sampler2DArray and folds the layer into a vec3 coordinate', () => {
    const fsG = emitGlslModule(arrMod, 'fragment');
    expect(fsG).toContain('uniform sampler2DArray arr_tex;');
    expect(fsG).toContain('texture(arr_tex, vec3(uv, float(1)))');
    expect(fsG).not.toContain('arr_smp');
    const vsG = emitGlslModule(arrMod, 'vertex');
    expect(vsG).toMatch(/textureLod\(arr_tex, vec3\(\w+, float\(1\)\), 0\.0\)/);
    expect(vsG).toContain('uniform sampler2DArray arr_tex;');
  });

  it('textureLoad folds the layer into an ivec3 fetch; textureDimensions is unchanged', () => {
    const loadFs = fn(
      'arr_load_fs',
      { inp: ArrOut },
      () =>
        textureLoad(arrTex.node, vec2i(0, 0), 1, u32(0)).add(
          toF32(textureDimensions(arrTex.node).x),
        ),
      { stage: 'fragment', retAttr: location(0, vec4fT) },
    );
    const m = dslModule({ uses: [ArrOut, arrTex, arrSmp], funcs: [arrVs, loadFs] });
    const fsG = emitGlslModule(m, 'fragment');
    expect(fsG).toContain('texelFetch(arr_tex, ivec3(ivec2(0, 0), int(1)), int(0u))');
    expect(fsG).toContain('uvec2(textureSize(arr_tex, 0))');
    const w = emitModule(m);
    expect(w).toContain('textureLoad(arr_tex, vec2<i32>(0, 0), 1, 0u)');
  });

  it('textureNumLayers (X-GIS #1658) reads the .z textureDimensions drops', () => {
    const layersFs = fn(
      'arr_layers_fs',
      { inp: ArrOut },
      () => vec4(toF32(textureNumLayers(arrTex.node)), 0, 0, 1),
      { stage: 'fragment', retAttr: location(0, vec4fT) },
    );
    const m = dslModule({ uses: [ArrOut, arrTex, arrSmp], funcs: [arrVs, layersFs] });
    expect(emitGlslModule(m, 'fragment')).toContain('uint(textureSize(arr_tex, 0).z)');
    expect(emitModule(m)).toContain('textureNumLayers(arr_tex)');
  });
});

describe('glsl-es300 / wgsl — integer texture reads (X-GIS #1703)', () => {
  const IntOut = ioStruct('IntOut', { pos: builtin('position', vec4fT), uv: location(0, vec2fT) });
  const uTex = resource('u_ids', texture2duT, { group: 0, binding: 0 });
  const iTex = resource('i_deltas', texture2diT, { group: 0, binding: 1 });
  const uArr = resource('u_atlas', texture2dArrayuT, { group: 0, binding: 2 });
  const intVs = fn(
    'int_vs',
    { uv: location(0, vec2fT) },
    ({ uv }) => {
      const o = IntOut.var('out');
      o.pos.assign(vec4(uv.x, uv.y, 0, 1));
      o.uv.assign(uv);
      return o;
    },
    { stage: 'vertex' },
  );
  const intFs = fn(
    'int_fs',
    { inp: IntOut },
    () =>
      vec4(
        toF32(textureLoad(uTex.node, vec2i(0, 0), 0).x),
        toF32(textureLoad(iTex.node, vec2i(1, 0), 0).y),
        toF32(textureLoad(uArr.node, vec2i(2, 0), 1, 0).z),
        1,
      ),
    { stage: 'fragment', retAttr: location(0, vec4fT) },
  );
  const intMod = dslModule({ uses: [IntOut, uTex, iTex, uArr], funcs: [intVs, intFs] });

  it('WGSL parameterizes the texture type on its element', () => {
    const w = emitModule(intMod);
    expect(w).toContain('var u_ids: texture_2d<u32>;');
    expect(w).toContain('var i_deltas: texture_2d<i32>;');
    expect(w).toContain('var u_atlas: texture_2d_array<u32>;');
    expect(w).toContain('textureLoad(u_ids, vec2<i32>(0, 0), 0u)');
    expect(w).toContain('textureLoad(u_atlas, vec2<i32>(2, 0), 1, 0u)');
  });

  it('GLSL prefixes the sampler type per element, and fetches through the same texelFetch', () => {
    const fsG = emitGlslModule(intMod, 'fragment');
    expect(fsG).toContain('uniform usampler2D u_ids;');
    expect(fsG).toContain('uniform isampler2D i_deltas;');
    expect(fsG).toContain('uniform usampler2DArray u_atlas;');
    expect(fsG).toContain('texelFetch(u_ids, ivec2(0, 0), int(0u))');
    expect(fsG).toContain('texelFetch(u_atlas, ivec3(ivec2(2, 0), int(1)), int(0u))');
  });

  it('every non-sampler2D type gets its own precision line, deduped and sorted', () => {
    expect(emitGlslModule(intMod, 'fragment')).toContain(
      'precision highp int;\n' +
        'precision highp isampler2D;\n' +
        'precision highp usampler2D;\n' +
        'precision highp usampler2DArray;\n',
    );
  });

  it('the precision lines stay keyed to the STAGE, and a float-only module emits none', () => {
    const vsG = emitGlslModule(intMod, 'vertex');
    expect(vsG).not.toContain('sampler');
    expect(vsG).toContain('precision highp int;\n\n');
  });

  it('an integer texture is a LOAD-ONLY resource — no sampler binding is emitted for it', () => {
    const fsG = emitGlslModule(intMod, 'fragment');
    expect(fsG).not.toContain('texture(u_ids');
    expect(emitModule(intMod)).not.toContain(': sampler;');
  });
});

describe('glsl-es300 — GlslEmitOptions.floatPrecision (X-GIS #1673)', () => {
  const HIGHP_HEADER = '#version 300 es\nprecision highp float;\nprecision highp int;\n\n';
  const MEDIUMP_HEADER = '#version 300 es\nprecision mediump float;\nprecision highp int;\n\n';

  const header = (glsl: string, expected: string): string => glsl.slice(0, expected.length);

  it('DEFAULT (option absent) emits the pre-#1673 header byte-for-byte, in BOTH stages', () => {
    expect(header(emitGlslModule(module, 'vertex'), HIGHP_HEADER)).toBe(HIGHP_HEADER);
    expect(header(emitGlslModule(module, 'fragment'), HIGHP_HEADER)).toBe(HIGHP_HEADER);
  });

  it("explicit {floatPrecision:'highp'} is byte-identical to omitting it entirely", () => {
    for (const stage of ['vertex', 'fragment'] as const)
      expect(emitGlslModule(module, stage, { floatPrecision: 'highp' })).toBe(
        emitGlslModule(module, stage),
      );
  });

  it("{floatPrecision:'mediump'} flips EXACTLY the float line, in BOTH stages", () => {
    for (const stage of ['vertex', 'fragment'] as const) {
      const base = emitGlslModule(module, stage);
      const med = emitGlslModule(module, stage, { floatPrecision: 'mediump' });
      expect(med).toContain('\nprecision highp int;\n');
      expect(med).not.toContain('precision mediump int;');
      expect(header(med, MEDIUMP_HEADER)).toBe(MEDIUMP_HEADER);
      expect(med.replace('precision mediump float;', 'precision highp float;')).toBe(base);
    }
  });

  const PArrOut = ioStruct('PrecArrOut', {
    pos: builtin('position', vec4fT),
    uv: location(0, vec2fT),
  });
  const pArrTex = resource('prec_arr_tex', texture2dArrayfT, { group: 0, binding: 0 });
  const pArrSmp = resource('prec_arr_smp', samplerT, { group: 0, binding: 1 });
  const pArrVs = fn(
    'prec_arr_vs',
    { uv: location(0, vec2fT) },
    ({ uv }) => {
      const o = PArrOut.var('out');
      o.pos.assign(vec4(uv.x, uv.y, 0, 1));
      o.uv.assign(uv);
      return o;
    },
    { stage: 'vertex' },
  );
  const pArrFs = fn(
    'prec_arr_fs',
    { inp: PArrOut },
    ({ inp }) => textureSample(pArrTex.node, pArrSmp.node, inp.uv, 1),
    { stage: 'fragment', retAttr: location(0, vec4fT) },
  );
  const pArrMod = dslModule({ uses: [PArrOut, pArrTex, pArrSmp], funcs: [pArrVs, pArrFs] });

  it('the X-GIS #1651 sampler2DArray line stays highp under mediump (it is not part of the knob)', () => {
    const HIGHP_ARR =
      '#version 300 es\nprecision highp float;\nprecision highp int;\n' +
      'precision highp sampler2DArray;\n\n';
    const MEDIUMP_ARR =
      '#version 300 es\nprecision mediump float;\nprecision highp int;\n' +
      'precision highp sampler2DArray;\n\n';
    expect(header(emitGlslModule(pArrMod, 'fragment'), HIGHP_ARR)).toBe(HIGHP_ARR);
    const med = emitGlslModule(pArrMod, 'fragment', { floatPrecision: 'mediump' });
    expect(med).toContain('precision highp sampler2DArray;');
    expect(med).not.toContain('precision mediump sampler2DArray;');
    expect(header(med, MEDIUMP_ARR)).toBe(MEDIUMP_ARR);
  });
});

describe('every spellable sampler type gets exactly the precision line GLSL ES 3.00 lacks', () => {
  const PREDECLARED = new Set(['sampler2D', 'samplerCube']);

  const bindingOnly = (type: ShaderType, count = 1): ModuleDecl =>
    ({
      consts: [],
      structs: [],
      bindings: Array.from({ length: count }, (_unused, i) => ({
        group: 0,
        binding: i,
        name: `probe_tex${String(i)}`,
        space: 'uniform',
        type,
      })),
      funcs: [],
    }) as unknown as ModuleDecl;

  const SAMPLER_TYPES: readonly ShaderType[] = [
    ...(['f32', 'i32', 'u32'] as const).flatMap((elem) =>
      (['2d', '2d-array', '3d', 'cube'] as const).map(
        (dim) => ({ kind: 'texture', dim, elem }) as unknown as ShaderType,
      ),
    ),
    ...(['2d', '2d-array', 'cube'] as const).map(
      (dim) => ({ kind: 'depth-texture', dim }) as unknown as ShaderType,
    ),
  ];

  it('declares fifteen distinct sampler spellings, of which thirteen need a line', () => {
    const spellings = SAMPLER_TYPES.map(
      (t) => /uniform (\w+) probe_tex0;/.exec(emitGlslModule(bindingOnly(t), 'fragment'))?.[1],
    );
    expect(spellings.filter((s) => s !== undefined)).toHaveLength(15);
    expect(new Set(spellings).size).toBe(15);
    expect(spellings.filter((s) => s !== undefined && !PREDECLARED.has(s))).toHaveLength(13);
  });

  it('emits the line exactly once for a type GLSL ES 3.00 does not predeclare, and never for one it does', () => {
    const wrong: string[] = [];
    for (const type of SAMPLER_TYPES) {
      const text = emitGlslModule(bindingOnly(type), 'fragment');
      const spelling = /uniform (\w+) probe_tex0;/.exec(text)?.[1] ?? '<not declared>';
      const lines = [...text.matchAll(/precision highp (\w+);/g)].map((m) => m[1]);
      const seen = lines.filter((l) => l === spelling).length;
      const want = PREDECLARED.has(spelling) ? 0 : 1;
      if (seen !== want) wrong.push(`${spelling}: ${String(seen)} lines, expected ${String(want)}`);
    }
    expect(wrong).toEqual([]);
  });

  it('emits one line for two bindings of the same sampler type, not two', () => {
    const text = emitGlslModule(
      bindingOnly({ kind: 'texture', dim: '2d', elem: 'u32' } as unknown as ShaderType, 2),
      'fragment',
    );
    expect([...text.matchAll(/precision highp usampler2D;/g)]).toHaveLength(1);
  });
});
