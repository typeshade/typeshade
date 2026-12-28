// Verifies: Rule 5.1 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { emitModule } from '../../../core/backends/wgsl.js';
import { compileModule } from '../../../core/oracle.js';
import { fp64Lower } from '../../../core/passes/fp64-lower.js';

const program = (type: 'f32' | 'f64', body: string, top: string): string => {
  const named = (text: string): string =>
    text.replace(/\bT\b/g, type).replace(/\bVec2\b/g, type === 'f64' ? 'vec2f64' : 'vec2');
  return `"use typeshade";
${named(top)}
export function t(d: ${type}, x: f32, n: u32): ${type} { ${named(body)} }
`;
};

describe('a number from 2^31 to 2^32 beside a double has one reading', () => {
  it.each([
    ['return f64(Math.max(d, 3000000000.));', 3000000000],
    ['return f64(Math.floor(d / 4294967295.));', 0],
    ['return f64(Math.fround(d / 2147483648.));', 1.5 / 2147483648],
    ['return f64(Math.abs(d - 3000000000.));', 2999999998.5],
    ['return f64(Math.max(x, 3000000000.));', 3000000000],
    ['const v = vec2(x, x) * 3000000000.; return f64(v.y);', 4500000000],
    ['const q = Math.max(x, 3000000000.); return f64(q);', 3000000000],
  ])('%s', (body, want) => {
    const { result } = bothTake(program('f64', body, ''));
    expect(result.eval('t', [1.5, 1.5, 5])).toBeCloseTo(want, 6);
  });
});

describe('a number from 2^31 to 2^32 beside a double is taken where it is beside an f32', () => {
  it.each([
    ['return T(max(3000000000., d));', 3000000000],
    ['return T(d > 1. ? 3000000000. : d);', 3000000000],
    ['return T(clamp(d, 0., 3000000000.));', 1.5],
    ['return T(n) / 4294967295.;', 5 / 4294967295],
    ['return T(n | 3000000000);', 3000000005],
    ['return d > 3000000000. ? 1. : d;', 1.5],
    ['const v = Vec2(d, d) * 3000000000.; return v.y / d;', 3000000000],
    ['const v = Vec2(d, d) * 3000000000.; return -v.y > d ? 1. : d;', 1.5],
    ['const v = Vec2(d, d) * 3000000000.; return max(-v.y, d);', 1.5],
    ['const v = Vec2(T(1.5), 3000000000.); return -v.y / d;', -2000000000],
    ['return abs(Vec2(3000000000., d).y);', 1.5],
    ['return -W.y / d;', -2000000000],
  ])('%s', (body, want) => {
    const top = body.includes('W.y') ? 'const W = Vec2(T(1.5), 3000000000.);' : '';
    for (const type of ['f32', 'f64'] as const) {
      const { result } = bothTake(program(type, body, top));
      expect(result.eval('t', [1.5, 1.5, 5])).toBeCloseTo(want, 6);
      expect(emitModule(result.module)).toContain('fn t(');
    }
  });

  it.each([
    ['return T(3000000000 | 0);', '3000000000 | 0', '', 'i32(3000000000 | 0)', 'i32'],
    ['return T(K);', 'K', 'const K = 3000000000 | 0;', 'const K = u32(3000000000 | 0)', 'u32'],
  ])('refuses %s, whose readings differ', (body, text, top, edit, value) => {
    for (const type of ['f32', 'f64'] as const)
      bothRefuse(
        program(type, body, top),
        'TS8003',
        `"${text}" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the ` +
          `"${type}()" does not say which value it means. Write "${edit}" for the ${value} value.`,
      );
  });
});

describe('a product of named numbers past the range of a double is computed by the shader', () => {
  it.each([
    ['return d + BIG * BIG;', Infinity],
    ['return d - BIG * BIG;', -Infinity],
    ['return -(BIG * BIG);', -Infinity],
    ['return d / (BIG * BIG);', 0],
    ['return d + f64(BIG * BIG);', Infinity],
    ['return d + f64(-BIG * BIG);', -Infinity],
    ['const q = BIG * BIG; return d + q;', Infinity],
    ['return vec2f64(f64(BIG * BIG), d).x;', Infinity],
    ['return d + BIG * BIG / BIG;', Math.fround(1e30)],
  ])('%s', (body, want) => {
    const { result } = bothTake(program('f64', body, 'const BIG = 1e30;'));
    for (const flavor of ['float', 'integer'] as const) {
      const lowered = compileModule(fp64Lower(result.module, { flavor }), { precision: 'f32' });
      expect((lowered.fns.t!([1.5, 0], 1.5, 5) as readonly number[])[0]).toBe(want);
    }
  });

  it.each([
    ['vec2f64', 'vec2f64(BIG * BIG, 1.)', '.x'],
    ['vec2f64', 'vec2f64(f64(BIG * BIG), 1.)', '.x'],
    ['array<f64, 2>', '[BIG * BIG, 1.]', '[0]'],
    ['array<f64, 2>', '[f64(BIG * BIG), 1.]', '[0]'],
  ])('in a constant of type %s', (type, value, read) => {
    const top = `const BIG = 1e30;\nconst FAR: ${type} = ${value};`;
    const { result } = bothTake(program('f64', `return FAR${read} + d;`, top));
    for (const fp64Flavor of ['float', 'integer'] as const)
      expect(emitModule(result.module, { fp64Flavor })).toMatch(/_k_FAR(: [^=]*)? = [^\n]*df64_/);
  });
});
