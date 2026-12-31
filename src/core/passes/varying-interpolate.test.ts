// The two units §53 added on the IR, exercised on the IR — not only through the
// `"use typeshade"` front end, which reaches both by a different route (the front end calls
// `interstageMismatches` itself, and the emit calls `flatIntegerVaryings` from the WGSL
// backend's `preOptimize` hook). A module assembled here is the other authoring surface, and
// it is the one that would carry a regression neither the goldens nor the front-end tests see.

import { describe, it, expect } from 'bun:test';
import {
  canonicalInterpolation,
  emittedInterpolation,
  flatIntegerVaryings,
  isIntegerVarying,
} from './varying-interpolate.js';
import { interstageMismatches } from './lint/rules/interstage-io.js';
import { compile } from '../../compiler/ts/compile.js';
import { emitModule, emitModuleAt } from '../backends/wgsl.js';
import type { Expr, FuncDecl, ModuleDecl, StructDecl } from '../ir/nodes.js';
import { f32T, u32T, vec2fT, vec2uT, vec4fT, structT } from '../ir/types.js';

const vsOut = (id: { type: typeof u32T | typeof vec2fT; interpolate?: string }): StructDecl => ({
  name: 'VsOut',
  fields: [
    { name: 'pos', type: vec4fT, builtin: 'position', attr: '@builtin(position)' },
    {
      name: 'id',
      type: id.type,
      location: 0,
      attr: '@location(0)',
      ...(id.interpolate !== undefined ? { interpolate: id.interpolate } : {}),
    },
  ],
});

const entry = (
  name: string,
  stage: FuncDecl['stage'],
  ret: FuncDecl['ret'],
  params: FuncDecl['params'] = [],
): FuncDecl => ({ name, params, ret, body: [], stage });

describe('the integer-varying predicate, shared by both writers and the interstage rule', () => {
  it('is the integer scalars and their vectors, and nothing else', () => {
    expect(isIntegerVarying(u32T)).toBe(true);
    expect(isIntegerVarying(vec2uT)).toBe(true);
    expect(isIntegerVarying(f32T)).toBe(false);
    expect(isIntegerVarying(vec2fT)).toBe(false);
  });

  it('answers what the pass will write, before the pass runs', () => {
    expect(emittedInterpolation({ type: u32T, location: 0 })).toBe('flat');
    expect(emittedInterpolation({ type: vec2fT, location: 0 })).toBeUndefined();
    // A `@builtin` has no location and takes no attribute.
    expect(emittedInterpolation({ type: u32T })).toBeUndefined();
    // What the author wrote wins, because the pass leaves it alone.
    expect(emittedInterpolation({ type: vec2fT, location: 0, interpolate: 'flat' })).toBe('flat');
  });

  it("fills in WGSL's own sampling defaults so two spellings compare equal", () => {
    expect(canonicalInterpolation('flat')).toBe(canonicalInterpolation('flat, first'));
    expect(canonicalInterpolation(undefined)).toBe(canonicalInterpolation('perspective'));
    expect(canonicalInterpolation(undefined)).toBe(canonicalInterpolation('perspective, center'));
    expect(canonicalInterpolation('linear')).toBe('linear, center');
    expect(canonicalInterpolation('flat')).not.toBe(canonicalInterpolation('flat, either'));
  });
});

describe('flatIntegerVaryings, on the IR', () => {
  const moduleWith = (s: StructDecl, fragParams: FuncDecl['params'] = []): ModuleDecl => ({
    consts: [],
    structs: [s],
    bindings: [],
    funcs: [
      entry('vs', 'vertex', structT('VsOut')),
      entry('fs', 'fragment', vec4fT, [
        ...(fragParams.length > 0 ? fragParams : [{ name: 'v', type: structT('VsOut') }]),
      ]),
    ],
  });

  it('gives an integer varying the attribute and leaves a float one alone', () => {
    const out = flatIntegerVaryings(moduleWith(vsOut({ type: u32T })));
    const id = out.structs[0]!.fields[1]!;
    expect(id.interpolate).toBe('flat');
    expect(id.attr).toBe('@location(0) @interpolate(flat)');
    const float = flatIntegerVaryings(moduleWith(vsOut({ type: vec2fT })));
    expect(float.structs[0]!.fields[1]!.interpolate).toBeUndefined();
  });

  it('is the identity for a module it changes nothing in, so the emit cannot move', () => {
    const m = moduleWith(vsOut({ type: vec2fT }));
    expect(flatIntegerVaryings(m)).toBe(m);
  });

  it('leaves an interpolation the author already wrote exactly as it is', () => {
    const out = flatIntegerVaryings(moduleWith(vsOut({ type: u32T, interpolate: 'flat, either' })));
    expect(out.structs[0]!.fields[1]!.interpolate).toBe('flat, either');
  });

  it('reaches a bare fragment PARAMETER, which no struct rewrite would', () => {
    const m = moduleWith(vsOut({ type: u32T }), [{ name: 'id', type: u32T, location: 0 }]);
    const fs = flatIntegerVaryings(m).funcs.find((f) => f.name === 'fs')!;
    expect(fs.params[0]!.attr).toBe('@location(0) @interpolate(flat)');
    // A VERTEX entry's `@location` parameters are vertex attributes, not varyings.
    const vertexIn: ModuleDecl = {
      consts: [],
      structs: [],
      bindings: [],
      funcs: [entry('vs', 'vertex', vec4fT, [{ name: 'a', type: u32T, location: 0 }])],
    };
    expect(flatIntegerVaryings(vertexIn)).toBe(vertexIn);
  });
});

describe('the flattening is a LOWERING, so every emit entry runs it', () => {
  // A module complete enough to EMIT — every path returns — which is what separates this from
  // the identity checks above: the question here is not what the pass does but whether the
  // writer ever reaches it.
  const zero: Expr = { op: 'lit', type: f32T, value: 0 };
  const emittable: ModuleDecl = {
    consts: [],
    structs: [vsOut({ type: u32T })],
    bindings: [],
    funcs: [
      {
        name: 'vs',
        params: [],
        ret: structT('VsOut'),
        stage: 'vertex',
        body: [
          {
            s: 'return',
            expr: {
              op: 'construct',
              type: structT('VsOut'),
              args: [
                { op: 'construct', type: vec4fT, args: [zero, zero, zero, zero] },
                { op: 'lit', type: u32T, value: 0 },
              ],
            },
          },
        ],
      },
      {
        name: 'fs',
        params: [{ name: 'v', type: structT('VsOut') }],
        ret: vec4fT,
        stage: 'fragment',
        body: [{ s: 'return', expr: { op: 'construct', type: vec4fT, args: [zero] } }],
      },
    ],
  };

  it('writes @interpolate(flat) at every optimization level, not only the default', () => {
    // `flatIntegerVaryings` lived in the WGSL backend's `optimize`, which only the default
    // path calls: `emitModuleAt(m, level)` — a public entry, and the one `measure()` uses —
    // went straight to `optimizeAt` and skipped it, writing an integral varying with no
    // `@interpolate(flat)`. That is `integral user-defined vertex outputs must have
    // '@interpolate(flat)'` on Tint, at every level but one. A lowering a module is wrong
    // without is not an optimization, so it runs before either tier now.
    for (const level of ['O0', 'O1', 'O2'] as const) {
      expect(emitModuleAt(emittable, level), level).toContain('@interpolate(flat) id: u32,');
    }
    expect(emitModule(emittable)).toContain('@interpolate(flat) id: u32,');
  });
});

describe('interstageMismatches, on the IR', () => {
  const pair = (out: StructDecl, into: StructDecl): ModuleDecl => ({
    consts: [],
    structs: out.name === into.name ? [out] : [out, into],
    bindings: [],
    funcs: [
      entry('vs', 'vertex', structT(out.name)),
      entry('fs', 'fragment', vec4fT, [{ name: 'v', type: structT(into.name) }]),
    ],
  });

  const fsIn = (type: typeof u32T | typeof vec2fT, interpolate?: string): StructDecl => ({
    name: 'FsIn',
    fields: [
      { name: 'pos', type: vec4fT, builtin: 'position', attr: '@builtin(position)' },
      {
        name: 'id',
        type,
        location: 0,
        attr: '@location(0)',
        ...(interpolate !== undefined ? { interpolate } : {}),
      },
    ],
  });

  it('is silent when the two sides agree', () => {
    expect(
      interstageMismatches([vsOut({ type: u32T })], pair(vsOut({ type: u32T }), fsIn(u32T)).funcs),
    ).toEqual([]);
  });

  it('names both sides of a type mismatch', () => {
    const m = pair(vsOut({ type: u32T }), fsIn(vec2fT));
    const found = interstageMismatches(m.structs, m.funcs);
    expect(found).toHaveLength(1);
    expect(found[0]!.message).toContain('leaves "vs" as u32');
    expect(found[0]!.message).toContain('enters "fs" as vec2<f32>');
    expect(found[0]!.fragment).toBe('fs');
  });

  it('takes the derived flat on one side and the written one on the other', () => {
    const m = pair(vsOut({ type: u32T, interpolate: 'flat' }), fsIn(u32T));
    expect(interstageMismatches(m.structs, m.funcs)).toEqual([]);
  });

  it('refuses two names at one slot, because GLSL ES 3.00 links a varying by NAME', () => {
    // Measured on a real WebGL2 context: this writer emits no explicit location for a
    // varying, so a vertex `id` read as a fragment `texCoord` is `FRAGMENT varying texCoord
    // does not match any VERTEX varying` at LINK time — after both stages compiled clean, and
    // in a message naming neither struct. WGSL links by slot and takes the pair, so this is
    // the one interstage rule that is GLSL's alone; one source, one program, is what §53 is
    // for, so the pair is refused whether or not the module has a GLSL half.
    const renamed: StructDecl = {
      name: 'FsIn',
      fields: [
        { name: 'pos', type: vec4fT, builtin: 'position', attr: '@builtin(position)' },
        { name: 'texCoord', type: u32T, location: 0, attr: '@location(0)' },
      ],
    };
    const m = pair(vsOut({ type: u32T }), renamed);
    const found = interstageMismatches(m.structs, m.funcs);
    expect(found).toHaveLength(1);
    expect(found[0]!.message).toContain('leaves "vs" as "id"');
    expect(found[0]!.message).toContain('enters "fs" as "texCoord"');
    expect(found[0]!.message).toContain('links a varying by name');
  });

  it("is silent with several entries of a stage, where the pairing is the host's", () => {
    const m = pair(vsOut({ type: u32T }), fsIn(vec2fT));
    const two = { ...m, funcs: [...m.funcs, entry('fs2', 'fragment', vec4fT)] };
    expect(interstageMismatches(two.structs, two.funcs)).toEqual([]);
  });
});

describe('an integer fragment parameter in a module with no varying struct', () => {
  const cases = [
    ['u32', 'v'],
    ['i32', 'v'],
    ['vec2u', 'v.x'],
    ['vec3i', 'v.z'],
  ] as const;
  for (const [type, read] of cases) {
    it(`${type} alone is flat on both targets`, () => {
      const r = compile(
        `"use typeshade"\n@fragment export function fs(v: location<1, ${type}>): vec4 { return vec4(f32(${read})); }\n`,
      );
      expect(r.diagnostics).toEqual([]);
      expect(r.wgsl).toContain('@location(1) @interpolate(flat) v: ');
      expect(r.glsl?.fragment).toMatch(/flat in \w+ \w*v\w*;/);
    });
  }

  it('an enum is flat, and a float beside it is not', () => {
    const r = compile(
      '"use typeshade"\nenum Mode { A, B }\n@fragment export function fs(m: location<0, Mode>, k: location<1, f32>): vec4 { return m === Mode.B ? vec4(k) : vec4(0.); }\n',
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toMatch(/@location\(0\) @interpolate\(flat\) m: /);
    expect(r.wgsl).toMatch(/@location\(1\) k: f32/);
  });

  it('a vertex attribute keeps no interpolation', () => {
    const r = compile(
      '"use typeshade"\n@vertex export function vs(id: location<0, u32>): vec4 { return vec4(f32(id)); }\n',
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).not.toContain('@interpolate');
  });
});
