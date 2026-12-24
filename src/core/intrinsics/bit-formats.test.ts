import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { INTRINSIC_HELPERS, INTRINSICS } from '../intrinsics.js';
import { compileModule } from '../oracle.js';
import { f32T, u32T, vec4fT, type Expr } from '../ir/index.js';
import { GLSL_BIT_FORMAT_PARAMETERS } from '../glsl-writer-names.js';
import { emitGlslModule } from '../backends/glsl.js';
import { constantSpelling } from './bit-formats.js';

const MARKS = ['«0»', '«1»', '«2»', '«3»', '«4»', '«5»', '«6»', '«7»'] as const;

const written = (text: string, mark: string): number => text.split(mark).length - 1;

describe('a GLSL spelling writes each argument at most once (Rule 7.9, #3080)', () => {
  it('in every row of INTRINSICS, at every argument count', () => {
    const twice: string[] = [];
    let spelled = 0;
    for (const [id, row] of Object.entries(INTRINSICS)) {
      for (let arity = 0; arity <= MARKS.length; arity++) {
        let text: string;
        try {
          text = row.glsl(MARKS.slice(0, arity));
        } catch {
          continue;
        }
        spelled++;
        if (MARKS.some((mark) => written(text, mark) > 1)) twice.push(`${id}/${arity}: ${text}`);
      }
    }
    expect(spelled).toBeGreaterThan(400);
    expect(twice).toEqual([]);
  });

  it('each helper reads its parameters, and the arithmetic is WGSL’s', () => {
    expect(INTRINSIC_HELPERS['pack4x8unorm']!.def).toContain(
      'uint(floor(0.5 + clamp(_fv.x, 0.0, 1.0) * 255.0))',
    );
    expect(INTRINSIC_HELPERS['pack4x8snorm']!.def).toContain(
      '(uint(int(floor(0.5 + clamp(_fv.w, -1.0, 1.0) * 127.0)) & 0xFF) << 24)',
    );
    expect(INTRINSIC_HELPERS['ldexp']!.def).toContain(
      '_fv * intBitsToFloat(((_fe >> 1) + 127) << 23) * intBitsToFloat(((_fe - (_fe >> 1)) + 127) << 23)',
    );
    expect(INTRINSIC_HELPERS['quantizeToF16Vec2']!.def).toContain(
      'vec2(unpackHalf2x16(packHalf2x16(vec2(_fv.x, 0.0))).x, unpackHalf2x16(packHalf2x16(vec2(_fv.y, 0.0))).x)',
    );
  });
});

const program = (type: string, value: string, use: string): string => `"use typeshade";
let g: f32 = 0.;
function w(x: f32): ${type} { for (let i: i32 = 0; i < 9; i++) { g += 1.; } return ${value}; }
function p(x: f32): f32 { return x + 2.; }
function r(x: f32): f32 { return x * 2.; }
export function t(x: f32): f32 {
  const k = x > 1. ? p : r;
  const v = k(${use});
  return v + g * 100.;
}
function h(x: f32): ${type} { let a = x; for (let i = 0; i < 3; i++) { a += 0.; } return ${value.replace(/\bx\b/g, 'a')}; }
@fragment export function fs(q: builtin<"position">): vec4f {
  return vec4f(t(0.), ${use.replace('w(x)', 'h(q.x)').replace(/(?<![.\w])x\b/g, 'q.x')}, 0, 1);
}
`;

const CASES: readonly (readonly [string, string, string, string, number])[] = [
  ['pack4x8unorm', 'vec4f', 'vec4f(x)', 'f32(pack4x8unorm(w(x)))', 900],
  ['pack4x8snorm', 'vec4f', 'vec4f(x)', 'f32(pack4x8snorm(w(x)))', 900],
  ['unpack4x8unorm', 'u32', 'u32(x)', 'unpack4x8unorm(w(x)).x', 900],
  ['unpack4x8snorm', 'u32', 'u32(x)', 'unpack4x8snorm(w(x)).x', 900],
  ['ldexp', 'f32', 'x + 1.', 'ldexp(w(x), 2)', 908],
  ['ldexp', 'i32', 'i32(x) + 2', 'ldexp(x + 1., w(x))', 908],
  ['ldexp', 'vec3i', 'vec3i(i32(x) + 2)', 'ldexp(vec3f(x + 1.), w(x)).x', 908],
  ['quantizeToF16', 'f32', 'x + 1.', 'quantizeToF16(w(x))', 902],
  ['quantizeToF16Vec2', 'vec2f', 'vec2f(x + 1.)', 'quantizeToF16(w(x)).x', 902],
  ['quantizeToF16Vec3', 'vec3f', 'vec3f(x + 1.)', 'quantizeToF16(w(x)).x', 902],
  ['quantizeToF16Vec4', 'vec4f', 'vec4f(x + 1.)', 'quantizeToF16(w(x)).x', 902],
];

const callsOf = (text: string, fn: string): number =>
  (text.match(new RegExp(`\\b${fn}\\(`, 'g'))?.length ?? 0) -
  (text.match(new RegExp(`^(?:fn |[a-z0-9]+ )${fn}\\(`, 'gm'))?.length ?? 0);

describe('a call in the argument of an emulated builtin runs as often as written (Rule 7.9)', () => {
  it.each(CASES)('%s of %s', (_, type, value, use, expected) => {
    const { result } = bothTake(program(type, value, use));
    const glsl = result.glsl!.fragment;
    expect(callsOf(glsl, 'w')).toBe(callsOf(result.wgsl!, 'w'));
    expect(callsOf(glsl, 'h')).toBe(1);
    const t = compileModule(result.module).fns['t'] as (x: number) => number;
    expect(t(0)).toBe(expected);
  });
});

const sample = (expression: string): string => `"use typeshade";
declare const tex: texture_2d<f32>;
declare const samp: sampler;
@fragment export function fs(p: builtin<"position">): vec4f { return ${expression}; }
`;
const S = 'textureSampleLevel(tex, samp, p.xy, 0)';

describe('a texture read in the argument of an emulated builtin happens once', () => {
  it.each([
    `vec4f(f32(pack4x8unorm(${S})))`,
    `vec4f(f32(pack4x8snorm(${S})))`,
    `unpack4x8unorm(u32(${S}.x))`,
    `unpack4x8snorm(u32(${S}.x))`,
    `vec4f(ldexp(${S}.x, 2))`,
    `vec4f(ldexp(1., i32(${S}.x)))`,
    `vec4f(ldexp(vec3f(1.), vec3i(${S}.xyz)), 1)`,
    `vec4f(quantizeToF16(${S}.x))`,
    `vec4f(quantizeToF16(${S}.xy), 0, 1)`,
    `vec4f(quantizeToF16(${S}.xyz), 1)`,
    `quantizeToF16(${S})`,
  ])('%s', (expression) => {
    const glsl = bothTake(sample(expression)).result.glsl!.fragment;
    expect(glsl.match(/textureLod\(/g)).toHaveLength(1);
  });
});

describe('the helpers that a module declares', () => {
  it('are one overload of _ldexp for each type that calls it, and no other', () => {
    const { result } = bothTake(sample('vec4f(ldexp(p.x, 2), ldexp(p.xy, vec2i(1, 2)), 1)'));
    const glsl = result.glsl!.fragment;
    expect([...glsl.matchAll(/^highp (\w+) _ldexp\(/gm)].map((m) => m[1])).toEqual([
      'float',
      'vec2',
    ]);
    expect(glsl).not.toContain('_pack4x8');
  });
});

describe('an override named like a parameter of a helper', () => {
  it.each(GLSL_BIT_FORMAT_PARAMETERS)('%s takes another name in the GLSL', (name) => {
    const glsl = bothTake(`"use typeshade";
const ${name}: override<i32> = 2;
@fragment export function fs(p: builtin<"position">): vec4f {
  return unpack4x8unorm(u32(p.x)) * ldexp(p.x, ${name});
}
`).result.glsl!.fragment;
    expect(glsl).toContain(`#define ${name}_ `);
    expect(glsl).not.toContain(`#define ${name} `);
  });
});

describe('the initializer of a GLSL global calls no helper', () => {
  it.each([
    ['const K = ldexp(f32(1.5), 3);', 'const float K = '],
    ['const K = ldexp(vec3f(1.5), vec3i(1, 2, 3));', 'const vec3 K = '],
    ['let K = ldexp(sqrt(f32(2.)), 3);', 'float K = '],
    ['const C = ldexp(sqrt(f32(2.)), 3);\nlet K = C;', 'const float C = '],
  ])('%s', (declaration, start) => {
    const glsl = bothTake(
      `"use typeshade";
${declaration}
@fragment export function fs(p: builtin<"position">): vec4f { return vec4f(f32(K.x)); }
`.replace('K.x', declaration.includes('vec3f') ? 'K.x' : 'K'),
    ).result.glsl!.fragment;
    const line = glsl.split('\n').find((l) => l.startsWith(start));
    expect(line).toContain('intBitsToFloat(');
    expect(glsl).not.toContain('_ldexp');
  });

  it('for a module constant of each builtin, in a module built without the front end', () => {
    const vector: Expr = {
      op: 'construct',
      type: vec4fT,
      args: [{ op: 'lit', type: f32T, value: 0.5 }],
    };
    const call: Expr = { op: 'call', type: u32T, fn: 'pack4x8unorm', args: [vector] };
    const { module } = bothTake(sample('vec4f(p.x)')).result;
    const glsl = emitGlslModule(
      {
        ...module,
        consts: [{ name: 'K', type: u32T, wgslValue: 0, cpuValue: 0, valueExpr: call }],
      },
      'fragment',
    );
    expect(glsl).toContain('K = (uint(floor(0.5 + clamp(vec4(0.5).x');
    expect(glsl).not.toContain('_pack4x8unorm');
  });

  it('has a spelling for each id that has a helper', () => {
    for (const id of Object.keys(INTRINSIC_HELPERS).filter((k) => !k.startsWith('storageFetch')))
      expect([id, constantSpelling(id, ['a', 'b'])]).not.toEqual([id, undefined]);
  });
});
