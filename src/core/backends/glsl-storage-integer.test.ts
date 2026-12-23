import { describe, it, expect } from 'bun:test';
import {
  emitGlslModule,
  type ShaderType,
  type Expr,
  type ModuleDecl,
  type StructDecl,
} from 'typeshade';
import { f32T, u32T, i32T, structT } from 'typeshade/core/ir';
import { FsOut, varref, lit, v4 } from '../testing/glsl-uniform-module.js';
import { residualMod, storageOf } from '../testing/glsl-storage-fixtures.js';

describe('glsl-es300 — integer storage lowers to a typed data texture', () => {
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
    expect(fs).not.toContain('float _sfetch(');
    expect(fs).not.toContain('idx_data[');
    expect(fs).not.toMatch(/uniform (?:highp )?sampler2D idx_data;/);
    expect(fs).not.toContain('floatBitsToUint');
  });

  it('a top-level array<i32> lowers to an isampler2D data texture (X-GIS #1703)', () => {
    const fs = emitGlslModule(intStorageMod('sign_data', i32T), 'fragment');
    expect(fs).toContain('uniform isampler2D sign_data;');
    expect(fs).toContain('precision highp isampler2D;');
    expect(fs).toContain('int _sfetchI(isampler2D t, int i) {');
    expect(fs).toContain('_sfetchI(sign_data,');
    expect(fs).not.toMatch(/uniform (?:highp )?sampler2D sign_data;/);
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
      expect(fs).not.toMatch(/uniform (?:highp )?sampler2D words;/);
      expect(fs).not.toContain('floatBitsToUint');
      expect(fs).not.toContain('intBitsToFloat');
    },
  );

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
    expect(fs).not.toMatch(/uniform (?:highp )?sampler2D flags;/);
  });
});
