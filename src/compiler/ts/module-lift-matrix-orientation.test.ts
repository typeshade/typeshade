// Verifies: Rule 7.4 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';

const unit = (n: number, k: number): string =>
  `vec${n}(${Array.from({ length: n }, (_, i) => (i === k ? '1.' : '0.')).join(', ')})`;

function liftsDivision(consts: string, divisor: string, n: number): boolean {
  const { result } = bothTake(`"use typeshade";
${consts}
const I = vec${n}(1.) / (${divisor});
@fragment export function fs(): vec4 { return vec4(I.x, I.y, 0., 1.); }
`);
  const lifted = /let _k_I = /.test(result.wgsl!);
  expect(/^const I\b/m.test(result.wgsl!)).toBe(!lifted);
  expect(result.glsl!.fragment).toContain(lifted ? '_k_I' : 'const');
  return lifted;
}

describe('the orientation and the order of a matrix operation decide the lift (issue 2026)', () => {
  const unitCases = (n: number, zero: number) =>
    Array.from({ length: n }, (_, k): [number, boolean] => [k, k === zero]);

  describe('a product of mat3x2 and vec3 holds the zero of one column', () => {
    for (const [k, lifts] of unitCases(3, 1)) {
      it(`reads column ${k}`, () => {
        const consts = 'const N = mat3x2(1., 2., 3., 0., 4., 5.);';
        expect(liftsDivision(consts, `N * ${unit(3, k)}`, 2)).toBe(lifts);
      });
    }
  });

  describe('a product of vec3 and mat2x3 holds the zero of one row', () => {
    for (const [k, lifts] of unitCases(3, 1)) {
      it(`reads row ${k}`, () => {
        const consts = 'const A = mat2x3(1., 3., 4., 2., 0., 5.);';
        expect(liftsDivision(consts, `${unit(3, k)} * A`, 2)).toBe(lifts);
      });
    }
  });

  describe('the transpose of mat2x3 times vec3 reads a row of the matrix', () => {
    for (const [k, lifts] of unitCases(3, 1)) {
      it(`reads row ${k}`, () => {
        const consts = 'const A = mat2x3(1., 3., 4., 2., 0., 5.);';
        expect(liftsDivision(consts, `transpose(A) * ${unit(3, k)}`, 2)).toBe(lifts);
      });
    }
  });

  describe('a product of mat2x3 and mat3x2 holds the zero of one column', () => {
    for (const [k, lifts] of unitCases(3, 2)) {
      it(`reads column ${k}`, () => {
        const consts =
          'const A = mat2x3(1., 2., 3., 4., 5., 6.); const B = mat3x2(1., 0., 0., 1., 4., -1.);';
        expect(liftsDivision(consts, `(A * B) * ${unit(3, k)}`, 3)).toBe(lifts);
      });
    }
  });

  describe('a product of two mat3x3 holds the zero of one column', () => {
    for (const [k, lifts] of unitCases(3, 2)) {
      it(`reads column ${k}`, () => {
        const consts =
          'const A = mat3x3(1., 2., 3., 4., 5., 6., 7., 8., 10.); const B = mat3x3(1., 0., 0., 0., 1., 0., 4., -1., 0.);';
        expect(liftsDivision(consts, `(A * B) * ${unit(3, k)}`, 3)).toBe(lifts);
      });
    }
  });

  describe('a product of two mat4x4 holds the zero of one column', () => {
    for (const [k, lifts] of unitCases(4, 3)) {
      it(`reads column ${k}`, () => {
        const consts =
          'const A = mat4x4(1., 2., 3., 4., 4., 5., 6., 7., 1., 1., 1., 1., 2., 2., 2., 2.); const B = mat4x4(1., 0., 0., 0., 0., 1., 0., 0., 0., 0., 1., 0., 4., -1., 0., 0.);';
        expect(liftsDivision(consts, `(A * B) * ${unit(4, k)}`, 4)).toBe(lifts);
      });
    }
  });

  it('keeps the order of the factors: the product of two matrices is not commutative', () => {
    const consts = 'const A = mat2x2(1., 0., 1., 1.); const B = mat2x2(1., 1., 0., 1.);';
    expect(liftsDivision(consts, `(A * B) * ${unit(2, 0)}`, 2)).toBe(false);
    expect(liftsDivision(consts, `(B * A) * ${unit(2, 1)}`, 2)).toBe(false);
    expect(liftsDivision(consts, `(A * B) * ${unit(2, 1)}`, 2)).toBe(false);
    const zeros = 'const A = mat2x2(1., 0., 0., 0.); const B = mat2x2(0., 0., 1., 0.);';
    expect(liftsDivision(zeros, `(A * B) * ${unit(2, 0)}`, 2)).toBe(true);
    expect(liftsDivision(zeros, `(B * A) * ${unit(2, 1)}`, 2)).toBe(true);
  });
});

describe('a matrix sum or product that overflows f32 (issue 2026)', () => {
  const cases: [string, string, number[]][] = [
    [
      'a sum',
      'const S = mat2x2(3e38, 0., 0., 1.) + mat2x2(3e38, 0., 0., 1.); const I = vec2(1.) / (S * vec2(1., 1.));',
      [0, 0.5, 0, 1],
    ],
    [
      'a product of two matrices',
      'const P = mat2x2(3e38, 0., 0., 1.) * mat2x2(3e38, 0., 0., 1.); const I = vec2(1.) / (P * vec2(1., 1.));',
      [0, 1, 0, 1],
    ],
    [
      'a sum of opposite infinities',
      'const P = mat2x2(3e38, 1., -3e38, 1.) * vec2(2., 2.); const I = vec2(1.) / P;',
      [0, 0.25, 0, 1],
    ],
  ];
  for (const [label, consts, want] of cases) {
    it(`lifts the constant that holds ${label}`, () => {
      const { result } = bothTake(`"use typeshade";
${consts}
@fragment export function fs(): vec4 { return vec4(I, 0., 1.); }
`);
      expect(result.wgsl).toContain('let _k_');
      expect(result.wgsl).not.toMatch(/^const I\b/m);
      const got = (result.eval('fs', []) as number[]).map(Math.fround);
      expect(got.slice(1)).toEqual(want.slice(1));
    });
  }
});
