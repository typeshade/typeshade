import { describe, expect, it } from 'bun:test';
import { compile } from './compile.js';
import { glslLibrary } from './glsl-library.js';
import { emitGlslFragment } from '../../core/backends/glsl.js';
import {
  fn,
  module,
  vec4,
  f32T,
  vec4fT,
  externFn,
  externVar,
  type FuncDecl,
} from '../../core/ir/index.js';

const UNDER = `"use typeshade";
export function under(acc: vec4, c: vec4): vec4 {
  return acc + (1. - acc.a) * c;
}
`;
const UNDER_TEXT = 'vec4 under(vec4 acc, vec4 c) {\n  return (acc + ((1.0 - acc.a) * c));\n}\n';
const HOST_HEADER = '#version 300 es\nprecision highp float;\nprecision highp int;\n';

const compiled = (source: string): ReturnType<typeof compile> => {
  const c = compile(source);
  expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  return c;
};

describe('glsl.library of a module with no stage entry (change 0176)', () => {
  it('is the declarations of the issue example, with no header', () => {
    expect(compiled(UNDER).glsl?.library).toBe(UNDER_TEXT);
  });

  it('makes the host header plus the library the program that glsl.fragment holds', () => {
    const glsl = compiled(UNDER).glsl!;
    expect(glsl.fragment).toBe(`${HOST_HEADER}\n${glsl.library}`);
  });

  it('keeps vertex and fragment as the whole-module text', () => {
    const glsl = compiled(UNDER).glsl!;
    expect(glsl.vertex).toBe(glsl.fragment);
    expect(glsl.fragment.startsWith(HOST_HEADER)).toBe(true);
  });

  it('puts the precision line of a sampler type first', () => {
    const library = compiled(`"use typeshade";
declare const ids: texture_2d<u32>;
export function pick(p: vec2i): u32 {
  return textureLoad(ids, p, 0).x;
}
`).glsl!.library!;
    expect(library.startsWith('precision highp usampler2D;\n')).toBe(true);
    expect(library).not.toContain('#version');
    expect(library).not.toContain('precision highp float;');
    expect(library).not.toContain('precision highp int;');
  });

  it('keeps the three lines of an override', () => {
    const library = compiled(`"use typeshade";
declare const gain: override<f32>;
export function scaled(x: f32): f32 {
  return x * gain;
}
`).glsl!.library!;
    expect(library).toContain('#ifndef gain\n#define gain 0.0\n#endif');
  });

  it('is the empty string for a module with no declaration', () => {
    expect(compiled('"use typeshade";\n').glsl?.library).toBe('');
  });

  it('is absent for a module with a fragment entry', () => {
    const c = compiled(`"use typeshade";
@fragment export function fs(): vec4 { return vec4(1., 0., 0., 1.); }
`);
    expect(c.glsl).toBeDefined();
    expect(c.glsl).not.toHaveProperty('library');
  });

  it('is absent for a module with a vertex entry', () => {
    const c = compiled(`"use typeshade";
@vertex export function vs(): builtin<"position", vec4> { return vec4(0., 0., 0., 1.); }
`);
    expect(c.glsl).not.toHaveProperty('library');
  });

  it('leaves glsl undefined for a module with only a compute entry', () => {
    const c = compiled(`"use typeshade";
declare const out: storage<array<f32>, "read_write">;
@compute([1]) export function main() { out[0] = 1.; }
`);
    expect(c.glsl).toBeUndefined();
    expect(c.diagnostics).toEqual([]);
  });
});

describe('the route that exists today, read from source', () => {
  it('gives the header as data, so preamble plus source is glsl.fragment', () => {
    const c = compiled(UNDER);
    const fragment = emitGlslFragment(c.module);
    expect(fragment.preamble).toEqual([
      '#version 300 es',
      'precision highp float;',
      'precision highp int;',
    ]);
    expect([...fragment.preamble, '', fragment.source].join('\n')).toBe(c.glsl!.fragment);
  });
});

describe('the names a host collides with', () => {
  const programs = {
    reserved: `"use typeshade";
export function mod(a: f32, b: f32): f32 { return a + b; }
export const gain = 2.;
interface P { x: f32 }
export function lift(p: P): f32 { return p.x * gain; }
`,
    f64: `"use typeshade";
export function add2(a: f64, b: f64): f64 { return a + b; }
`,
    bits: `"use typeshade";
export function ones(x: u32): u32 { return countOneBits(x); }
`,
  };

  it.each(Object.entries(programs))(
    'every name that declares lists is a name of the library text: %s',
    (_name, source) => {
      const c = compiled(source);
      const library = c.glsl!.library!;
      const declares = emitGlslFragment(c.module).declares;
      const listed = [
        ...declares.functions,
        ...declares.structs,
        ...declares.bindings,
        ...declares.consts,
      ];
      for (const name of listed) expect(library).toMatch(new RegExp(`\\b${name}\\b`));
    },
  );

  it('spells a helper named mod as mod_', () => {
    const library = compiled(programs.reserved).glsl!.library!;
    expect(library).toContain('mod_(');
    expect(emitGlslFragment(compiled(programs.reserved).module).declares.functions).toContain(
      'mod_',
    );
  });

  it('lists _fp64 and the df64 helpers of an f64 module', () => {
    const declares = emitGlslFragment(compiled(programs.f64).module).declares;
    expect(declares.bindings).toContain('_fp64');
    expect(declares.functions).toEqual(expect.arrayContaining(['df64_twoSum', 'df64_add']));
  });

  it('does not list _popcnt in declares, though the library text defines it', () => {
    const c = compiled(programs.bits);
    expect(c.glsl!.library).toContain('_popcnt(');
    expect(emitGlslFragment(c.module).declares.functions).toEqual(['ones']);
  });
});

describe('a module whose text the host cannot paste', () => {
  const caller = (): FuncDecl => {
    const hostFn = externFn('host_tone', { x: f32T }, f32T);
    return fn('tone', { x: f32T }, f32T, ({ x }) => hostFn(x));
  };

  it('has no library for an externFn, and says why', () => {
    const result = glslLibrary(module({ funcs: [caller()] }));
    expect(result).toEqual({
      refusal:
        'the module needs host symbols (host_tone) that glsl.library does not list, so it is not ' +
        'given; read requires of emitGlslFragment instead',
      fragmentHasIt: true,
    });
  });

  it('has no library for an externVar, and says why', () => {
    const uGain = externVar('u_gain', f32T);
    const f = fn('scaled', { x: f32T }, f32T, ({ x }) => x.mul(uGain.node));
    const result = glslLibrary(module({ funcs: [f], externs: [uGain.decl] }));
    expect(result).toEqual({
      refusal:
        'the module needs host symbols (u_gain) that glsl.library does not list, so it is not ' +
        'given; read requires of emitGlslFragment instead',
      fragmentHasIt: true,
    });
  });

  it('has no library for a module that needs an #extension line, and says why', () => {
    const m = module({
      enables: ['multiview'],
      funcs: [fn('tone', { c: vec4fT }, vec4fT, ({ c }) => c.add(vec4(1, 1, 1, 1)))],
    });
    expect(emitGlslFragment(m).preamble).toContain('#extension GL_OVR_multiview2 : require');
    expect(glslLibrary(m)).toEqual({
      refusal:
        'the module needs an #extension directive, which must come before every other token of ' +
        'the host shader, so glsl.library is not given; paste the result of emitGlslFragment instead',
      fragmentHasIt: true,
    });
  });
});

const SHAPES = `abstract class Shape {
  r: f32 = 1;
  abstract area(): f32;
}
class Disc extends Shape {
  area(): f32 { return 3. * this.r * this.r; }
}
class Square extends Shape {
  side: f32 = 2;
  area(): f32 { return this.side * this.side; }
}
`;

describe('a call that only a stage entry resolves', () => {
  const recursion = `"use typeshade";
export function fact(n: i32): i32 {
  if (n <= 1) { return 1; }
  return n * fact(n - 1);
}
`;
  const downcast = `"use typeshade";
${SHAPES}
export function sideOf(make: f32): f32 {
  const s: Shape = make > 0. ? new Square() : new Disc();
  const q = s as Square;
  return q.side;
}
`;
  const logging = `"use typeshade";
export function t(n: u32): u32 { console.log(n); return n; }
`;
  const checkedCastWarning =
    'Backend emit failed: the module has a checked cast or a recursive call, whose check is written only into a stage entry, ' +
    'so glsl.library is not given; add an entry or read requires of emitGlslFragment instead';

  it.each([
    ['recursion', recursion],
    ['a checked downcast', downcast],
  ])('has no library for %s, and says why', (_name, source) => {
    const c = compile(source);
    expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(c.glsl).toBeDefined();
    expect(c.glsl).not.toHaveProperty('library');
    expect(c.diagnostics.map((d) => [d.category, d.message])).toEqual([
      ['warning', checkedCastWarning],
    ]);
  });

  it('gives a library to a module that only logs, with no warning', () => {
    const c = compile(logging);
    expect(c.diagnostics).toEqual([]);
    expect(c.glsl?.library).toContain('uint t(uint n) {');
    expect(c.glsl?.library).not.toContain('console.log(');
  });

  it.each([
    ['recursion', recursion],
    ['a checked downcast', downcast],
    ['logging', logging],
    ['the issue example', UNDER],
  ])('never emits check.cast into a library: %s', (_name, source) => {
    expect(compile(source).glsl?.library ?? '').not.toContain('check.cast');
  });
});
