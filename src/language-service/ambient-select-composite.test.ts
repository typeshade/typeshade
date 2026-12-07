import { describe, expect, it } from 'vitest';
import { bothHalves, bothTake } from '../testing/both-halves.js';

const PRELUDE = `"use typeshade";
interface S { a: f32 }
class K { x: f32 = 1.; constructor() {} }
`;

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

  it('refuses two arms of different types, in both halves', () => {
    const source = `${PRELUDE}export function g(a: mat3x3, b: mat2x3, c: bool) { return select(a, b, c); }\n`;
    const halves = bothHalves(source);
    expect(halves.compiler).toHaveLength(1);
    expect(halves.compiler[0]).toContain('select arm type mismatch');
    expect(halves.editor).toContain(halves.compiler[0]);
  });

  it('refuses an optional arm, in both halves', () => {
    const source = `${PRELUDE}export function g(a: S | undefined, b: S | undefined, c: bool) { return select(a, b, c); }\n`;
    const halves = bothHalves(source);
    expect(halves.compiler.length).toBeGreaterThan(0);
    expect(halves.editor).toEqual(halves.compiler);
  });

  it('keeps the hover of select', () => {
    const halves = bothTake(
      `${PRELUDE}export function g(a: S, b: S, c: bool) { return select(a, b, c); }\n`,
    );
    expect(halves.hover('select')).toContain('Returns `trueValue` where `cond` is true');
  });
});
