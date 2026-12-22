// Verifies: Rule 7.4 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import {
  LEVELS,
  expectValue,
  formEntry,
  takeForm,
  wgslAt,
  type Level,
} from '../../testing/direct-form.js';

function takeAt(expr: string, levels: readonly Level[], wgsl: string, x: number, want: number) {
  const halves = takeForm(expr);
  for (const level of levels) expect(wgslAt(halves, level), `${expr} ${level}`).toContain(wgsl);
  expect(expectValue(halves, x), expr).toBe(want);
}

describe('a constant shift amount outside 0 to 31, written in a function (change 0168, P2b)', () => {
  it('folds the amount to amount & 31 before the IR, a negative amount included', () => {
    takeAt('f32(u32(uv.x) << 32)', ['O0'], 'f32((u32(uv.x) << 0u))', 3, 3);
    takeAt('f32(u32(uv.x) << 32)', ['O2'], 'f32(u32(uv.x))', 3, 3);
    takeAt('f32(1 << 40)', LEVELS, '256.0', 3, 256);
    takeAt('f32(1 << 32)', LEVELS, '1.0', 3, 1);
    takeAt('f32(u32(uv.x) << -1)', LEVELS, 'f32((u32(uv.x) << 31u))', 3, 2147483648);
    takeAt('f32(1 << -1)', LEVELS, '-2147483648.0', 3, -2147483648);
    takeAt('f32(i32(uv.x) >> -1)', LEVELS, 'f32((i32(uv.x) >> 31u))', 3, 0);
    takeAt('f32(i32(uv.x) << -1)', LEVELS, 'f32((i32(uv.x) << 31u))', 3, -2147483648);
    takeAt('f32(u32(uv.x) >> 33)', LEVELS, 'f32((u32(uv.x) >> 1u))', 3, 1);
    takeAt('f32(u32(uv.x) << (16 + 16))', ['O0'], '(u32(uv.x) << 0u)', 3, 3);
  });

  it('folds an amount that the author spelled through a const', () => {
    const module = 'const BITS: u32 = 32;';
    const halves = takeForm('f32(u32(uv.x) << BITS)', '', module);
    expect(wgslAt(halves, 'O0')).toContain('(u32(uv.x) << 0u)');
    expect(expectValue(halves, 3)).toBe(3);
    const negative = takeForm('f32(u32(uv.x) << n)', '  const n: i32 = -1\n');
    expect(wgslAt(negative, 'O0')).toContain('(u32(uv.x) << 31u)');
    expect(expectValue(negative, 3)).toBe(2147483648);
  });

  it('folds the amount of a compound shift', () => {
    const cases: [string, 'u32' | 'i32', string, number][] = [
      ['x <<= 32', 'u32', 'x <<= 0u;', 3],
      ['x >>= 40', 'i32', 'x >>= 8u;', 0],
      ['x <<= -1', 'u32', 'x <<= 31u;', 2147483648],
      ['x >>= -1', 'i32', 'x >>= 31u;', 0],
    ];
    for (const [body, type, wgsl, want] of cases) {
      const halves = takeForm('f32(x)', `  let x: ${type} = ${type}(uv.x)\n  ${body}\n`);
      for (const level of LEVELS) expect(wgslAt(halves, level), body).toContain(wgsl);
      expect(expectValue(halves, 3), body).toBe(want);
    }
  });

  it('takes 0 and 31, and a run-time amount, as before', () => {
    for (const expr of [
      'f32(u32(uv.x) >> 31)',
      'f32(u32(uv.x) << 0)',
      'f32(u32(uv.x) << u32(uv.y))',
    ]) {
      takeForm(expr);
    }
  });
});

describe('a constant shift amount past the range of u32 or i32 (change 0168, P2b, D-b)', () => {
  const PAST = '((1<<30)*4)';

  it('folds the amount to amount & 31, which is the value of JavaScript', () => {
    const cases: [string, string, number][] = [
      [`f32(1 << ${PAST})`, '(1 << 0u)', 1],
      [`f32(u32(uv.x) << ${PAST})`, '(u32(uv.x) << 0u)', 3],
      [`f32(u32(uv.x) >> (${PAST} + 5))`, '(u32(uv.x) >> 5u)', 0],
      [`f32(i32(uv.x) << (-(1<<30)*4 - 1))`, '(i32(uv.x) << 31u)', -2147483648],
      ['f32(1 << -4294967296)', '1.0', 1],
    ];
    for (const [expr, wgsl, want] of cases) {
      const halves = takeForm(expr);
      expect(wgslAt(halves, 'O0'), expr).toContain(wgsl);
      expect(expectValue(halves, 3), expr).toBe(want);
    }
    const negative = takeForm('f32(1 << (-(1<<30)*4 - 1))');
    for (const level of LEVELS) expect(wgslAt(negative, level)).toContain('-2147483648');
    expect(expectValue(negative, 3)).toBe(-2147483648);
  });

  it('pins the neighbours that were taken before', () => {
    const cases: [string, string, number][] = [
      ['f32(1 << 31)', '-2147483648.0', -2147483648],
      ['f32(1 << 32)', '1.0', 1],
      ['f32(1 << 40)', '256.0', 256],
      ['f32(i32(1 << 4294967295))', '-2147483648.0', -2147483648],
    ];
    for (const [expr, wgsl, want] of cases) {
      const halves = takeForm(expr);
      for (const level of LEVELS) expect(wgslAt(halves, level), expr).toContain(wgsl);
      expect(expectValue(halves, 3), expr).toBe(want);
    }
  });

  it('folds the amount of a compound shift', () => {
    const cases: [string, 'u32' | 'i32', string, number][] = [
      [`x <<= ${PAST}`, 'u32', 'x <<= 0u;', 3],
      [`x >>= ${PAST} + 3`, 'i32', 'x >>= 3u;', 0],
      ['x <<= -(1<<30)*4 - 1', 'u32', 'x <<= 31u;', 2147483648],
    ];
    for (const [body, type, wgsl, want] of cases) {
      const halves = takeForm('f32(x)', `  let x: ${type} = ${type}(uv.x)\n  ${body}\n`);
      for (const level of LEVELS) expect(wgslAt(halves, level), body).toContain(wgsl);
      expect(expectValue(halves, 3), body).toBe(want);
    }
  });
});

describe('a constant vector shift amount outside 0 to 31, written in a function (change 0168, P2b)', () => {
  const vec = (body: string, type: 'vec2u' | 'vec2i' = 'vec2u') =>
    formEntry(
      'f32(r.x) + f32(r.y)',
      `  let x: ${type} = ${type}(${type === 'vec2u' ? 'u32' : 'i32'}(uv.x), 1)\n  let r: ${type} = ${body}\n`,
    );

  it('folds each component, in both halves', () => {
    const cases: [string, string, number, ('vec2u' | 'vec2i')?][] = [
      ['x << vec2u(32, 1)', 'vec2<u32>(0u, 1u)', 5],
      ['x >> vec2u(33)', 'vec2<u32>(1u, 1u)', 1],
      ['x << (vec2u(16) + vec2u(16, 0))', 'vec2<u32>(0u, 16u)', 65539],
      ['x << vec2i(-1, 2)', 'vec2<u32>(vec2<i32>(31, 2))', 4 - 2147483648, 'vec2i'],
    ];
    for (const [body, wgsl, want, type] of cases) {
      const halves = bothTake(vec(body, type));
      for (const level of LEVELS) expect(wgslAt(halves, level), body).toContain(wgsl);
      expect(expectValue(halves, 3), body).toBe(want);
    }
  });

  it('takes a vector of amounts in range, and one that is not constant', () => {
    for (const body of ['x << vec2u(31, 0)', 'x << vec2u(u32(uv.y), 40)']) {
      bothTake(vec(body));
    }
  });
});
