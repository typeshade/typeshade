import { describe, it, expect } from 'bun:test';
import {
  emitGlslModule,
  INTRINSIC_HELPERS,
  spellIntrinsic,
  type ShaderType,
  type Expr,
  type ModuleDecl,
} from 'typeshade';
import { f32T, u32T, i32T, structT } from 'typeshade/core/ir';
import { FsOut, varref, lit, v4 } from '../testing/glsl-uniform-module.js';
import { storageOf } from '../testing/glsl-storage-fixtures.js';

describe('glsl-es300 — storage fetch spells a helper call (X-GIS #1878)', () => {
  const arrOf = (elem: ShaderType): ShaderType => ({ kind: 'array', elem }) as ShaderType;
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
    expect(fs).toContain('float _sfetch(highp sampler2D t, int i) {');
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
    expect(fs).toContain('float _sfetch(highp sampler2D t, int i) {');
    expect(fs).toMatch(/_sfetch\(data, int\(/);
  });

  it('the table\u2019s `fn` is the name the spelling actually calls', () => {
    for (const [id, h] of Object.entries(INTRINSIC_HELPERS)) {
      const args = id.startsWith('storageFetch') ? 't, int(i)' : 't, i';
      expect(spellIntrinsic('glsl', id, ['t', 'i'])).toBe(`${h.fn}(${args})`);
      expect(h.def).toContain(`${h.fn}(`);
    }
  });
});
