import { describe, it, expect } from 'bun:test';
import { emitGlslModule, type ShaderType, type ModuleDecl } from 'typeshade';
import { vec4fT, f32T, u32T, structT } from 'typeshade/core/ir';
import { FsOut, varref, lit, v4 } from '../testing/glsl-uniform-module.js';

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
    expect(fs).toContain('uniform highp sampler2D data;');
    expect(fs).toContain(
      'float _sfetch(highp sampler2D t, int i) {\n  int w = textureSize(t, 0).x;\n  return texelFetch(t, ivec2(i % w, i / w), 0).r;\n}',
    );
    expect(fs).toMatch(/_sfetch\(data, /);
    expect(fs).not.toContain('data[');
  });

  it('a storage module emits by DEFAULT (no opts) and spells the data-texture fetch', () => {
    expect(() => emitGlslModule(storageMod, 'fragment')).not.toThrow();
    const fs = emitGlslModule(storageMod, 'fragment');
    expect(fs).toContain('uniform highp sampler2D data;');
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
    expect(fs).toContain('uniform highp sampler2D tint;');
    expect(fs).toMatch(/vec4\(/);
    const fetches = fs.match(/_sfetch\(tint,/g) ?? [];
    expect(fetches.length).toBe(4);
    expect(fs).not.toContain('tint[');
  });
});
