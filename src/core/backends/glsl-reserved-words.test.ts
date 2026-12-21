import { describe, it, expect } from 'bun:test';
import {
  emitGlslModule,
  type ShaderType,
  type ModuleDecl,
  type StructDecl,
  type FuncDecl,
} from 'typeshade';
import {
  vec2fT,
  f32T,
  texture2dfT,
  texture2dArrayfT,
  texture2duT,
  texture2diT,
  texture2dArrayuT,
  texture2dArrayiT,
  structT,
} from 'typeshade/core/ir';
import { FsOut, param, varref, fld, lit, v4 } from '../testing/glsl-uniform-module.js';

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
