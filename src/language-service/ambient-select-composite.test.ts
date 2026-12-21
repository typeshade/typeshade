import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../testing/both-halves.js';

const PRELUDE = `"use typeshade";
interface S { a: f32 }
class K { x: f32 = 1.; constructor() {} }
`;

const HANDLE = (type: string): string =>
  `select cannot take ${type} arms: a resource handle is not a value, and no variable can hold one. Read each resource where it is used, and select between the results.`;
const RUNTIME_ARRAY = (type: string): string =>
  `select cannot take ${type} arms: a runtime-sized array has no size to copy, and no variable can hold one. Select between the elements you read.`;
const HOLDS_RUNTIME_ARRAY = (type: string): string =>
  `select cannot take ${type} arms: ${type} holds a runtime-sized array, which has no size to copy, and no variable can hold it. Select between the values you read from it.`;

const REFUSED: Readonly<Record<string, string>> = {
  'texture_2d<f32>': HANDLE('texture_2d<f32>'),
  texture_depth_2d: HANDLE('texture_depth_2d'),
  sampler: HANDLE('sampler'),
  sampler_comparison: HANDLE('sampler_comparison'),
  'array<f32>': RUNTIME_ARRAY('array<f32>'),
  P: HOLDS_RUNTIME_ARRAY('P'),
  'array<array<f32>, 2>': HOLDS_RUNTIME_ARRAY('array<array<f32>, 2>'),
};

const pick = (type: string, condition = 'bool'): string =>
  `${PRELUDE}export function g(a: ${type}, b: ${type}, c: ${condition}) { return select(a, b, c); }\n`;

const VALUE_TYPES = [
  'mat3x3',
  'mat2x3',
  'mat3x3<f64>',
  'S',
  'K',
  'array<f32, 2>',
  'array<vec2, 3>',
  '[f32, f32]',
] as const;

describe('select over a matrix, a struct or a fixed array', () => {
  for (const type of VALUE_TYPES) {
    it(`takes ${type} with a bool condition, in both halves`, () => {
      bothTake(pick(type));
    });
  }

  it('lowers to an if on both targets, with the three arguments evaluated in order', () => {
    const source = `"use typeshade";
interface S { a: f32 }
export function pick(a: S, b: S, c: bool): S { return select(a, b, c); }
@fragment export function fs(uv: location<0, vec2>): vec4 {
  const s = pick({ a: 1. }, { a: 2. }, uv.x > 0.5);
  return vec4(s.a, 0., 0., 1.);
}
`;
    const { result } = bothTake(source);
    expect(result.wgsl).toMatch(
      /var _sel\d+: S;\s+if \(\(uv\.x > 0\.5\)\) \{\s+_sel\d+ = S\(2\.0\);\s+\} else \{\s+_sel\d+ = S\(1\.0\);/,
    );
    expect(result.wgsl).not.toContain('select(a, b');
    expect(result.glsl?.fragment).toMatch(/S _sel\d+;\s+if \(/);
  });

  it('refuses a vector condition over a composite, in both halves, with the sentence of the compiler', () => {
    for (const type of ['mat3x3', 'S', 'array<f32, 2>']) {
      const halves = bothHalves(pick(type, 'vec2b'));
      expect(halves.compiler).toHaveLength(1);
      expect(halves.compiler[0]).toContain('picks per component and needs 2-component arms');
      expect(halves.editor).toEqual(halves.compiler);
    }
  });

  it('refuses a condition that is no bool, in both halves', () => {
    for (const type of ['mat3x3', 'S']) {
      const halves = bothHalves(pick(type, 'f32'));
      expect(halves.compiler).toHaveLength(1);
      expect(halves.compiler[0]).toContain('select condition must be bool or a vector of bools');
      expect(halves.editor).toEqual(halves.compiler);
    }
  });

  it('refuses two arms of different types, with the sentence of the compiler alone', () => {
    const source = `${PRELUDE}export function g(a: mat3x3, b: mat2x3, c: bool) { return select(a, b, c); }\n`;
    const halves = bothHalves(source);
    const sentence = 'typeshade TS8003: select arm type mismatch: mat3x3 vs mat2x3.';
    expect(halves.compiler).toEqual([sentence]);
    expect(halves.editor).toEqual([sentence]);
  });

  it('refuses an optional arm, with the sentence of the compiler alone', () => {
    const source = `${PRELUDE}export function g(a: S | undefined, b: S | undefined, c: bool) { return select(a, b, c); }\n`;
    const halves = bothHalves(source);
    const sentence =
      'typeshade TS8003: "a" is "S | undefined" here, and argument 1 of "select" takes a S. Test it first, "if (a !== undefined)", or give the absent case a value, "a ?? S()".';
    expect(halves.compiler).toEqual([sentence]);
    expect(halves.editor).toEqual([sentence]);
  });

  it('keeps the hover of select', () => {
    const halves = bothTake(
      `${PRELUDE}export function g(a: S, b: S, c: bool) { return select(a, b, c); }\n`,
    );
    expect(halves.hover('select')).toContain('Returns `trueValue` where `cond` is true');
  });

  const NOT_TAKEN = (type: string): string =>
    `typescript 2769: No overload matches this call.\n  The last overload gave the following error.\n    Argument of type '${type}' is not assignable to parameter of type 'never'.`;

  const EXCLUDED: readonly (readonly [form: string, type: string, shown: string])[] = [
    ['a texture', 'texture_2d<f32>', 'texture_2d<f32>'],
    ['a depth texture', 'texture_depth_2d', 'texture_depth_2d'],
    ['a sampler', 'sampler', 'sampler'],
    ['a comparison sampler', 'sampler_comparison', 'sampler_comparison'],
    ['a function', '() => f32', '() => f32'],
    ['a runtime-sized array', 'array<f32>', 'array<f32, number>'],
    ['a struct that holds a runtime-sized array', 'P', 'P'],
    ['an array of runtime-sized arrays', 'array<array<f32>, 2>', 'array<array<f32, number>, 2>'],
  ];

  for (const [form, type, shown] of EXCLUDED) {
    if (REFUSED[type] === undefined) {
      it(`reports select over ${form} in the editor`, () => {
        const source = `${PRELUDE}interface P { xs: array<f32>; k: f32 }\nexport function g(a: ${type}, b: ${type}, c: bool) { return select(a, b, c); }\n`;
        expect(bothHalves(source).editor).toEqual([NOT_TAKEN(shown)]);
      });
    }

    it(`refuses select over ${form} with the sentence of the compiler alone, in both halves`, () => {
      const source = `${PRELUDE}interface P { xs: array<f32>; k: f32 }\nexport function g(a: ${type}, b: ${type}, c: bool) { return select(a, b, c); }\n`;
      const sentence = REFUSED[type];
      if (sentence === undefined) {
        expect(bothHalves(source).compiler).toEqual([]);
        return;
      }
      bothRefuse(source, 'TS8003', sentence);
    });
  }

  it('keeps the types of select over scalars and vectors', () => {
    const body = (expression: string): string =>
      `${PRELUDE}export function g(k: i32, f: f32, c: bool, m: vec2b, v: vec2) {\n  const r = ${expression}\n  return r\n}\n`;
    const typeOf = (expression: string): string | undefined =>
      bothTake(body(expression)).hover('r =');
    expect(typeOf('select(0, k, c)')).toContain('i32');
    expect(typeOf('select(1., 2., c)')).toContain('f32');
    expect(typeOf('select(v, v, m)')).toContain('vec2');
  });

  const LOWERED: readonly (readonly [
    form: string,
    type: string,
    first: string,
    second: string,
    read: string,
  ])[] = [
    ['a matrix', 'mat3x3', 'mat3x3()', 'mat3x3(1., 0., 0., 0., 1., 0., 0., 0., 1.)', 's[1].y'],
    ['a class instance', 'K', 'new K()', 'new K()', 's.x'],
    ['an array', 'array<f32, 2>', 'array(uv.x, uv.y)', 'array(uv.y, uv.x)', 's[u32(uv.y)]'],
    ['a tuple', '[f32, f32]', '[uv.x, uv.y]', '[uv.y, uv.x]', 's[u32(uv.y)]'],
  ];

  for (const [form, type, first, second, read] of LOWERED) {
    it(`lowers select over ${form} to an if on both targets`, () => {
      const source = `${PRELUDE}export function pick(a: ${type}, b: ${type}, c: bool): ${type} { return select(a, b, c); }
@fragment export function fs(uv: location<0, vec2>): vec4 {
  const s = pick(${first}, ${second}, uv.x > 0.5);
  return vec4(${read}, 0., 0., 1.);
}
`;
      const { result } = bothTake(source);
      expect(result.wgsl).toMatch(
        /var (_sel\d+|s): [^;]+;[\s\S]*?if \(\(uv\.x > 0\.5\)\) \{\s+(_sel\d+|s) = /,
      );
      expect(result.wgsl).not.toContain('select(');
      expect(result.glsl?.fragment).toMatch(
        /(_sel\d+|s)( = [^;]+)?;[\s\S]*?if \(\(uv\.x > 0\.5\)\) \{\s+(_sel\d+|s)(\[\d\])? = /,
      );
    });
  }
});
