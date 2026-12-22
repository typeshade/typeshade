// Verifies: Rule 7.4 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';

const program = (consts: string, read: string): string => `"use typeshade";
${consts}
@fragment export function fs(): vec4 { return ${read}; }
`;

describe('a constant defined by matrix arithmetic that divides by zero (issue 2026)', () => {
  const cases: [string, string, string, string, number[]][] = [
    [
      'the product of a matrix and a scalar, and of a matrix and a vector',
      'const M = mat2x2(1., 0., 0., 0.) * 2.; const I = vec2(1., 1.) / (M * vec2(1., 1.));',
      'vec4(I, 0., 1.)',
      'I',
      [0.5, Infinity, 0, 1],
    ],
    [
      'the product of a row vector and a matrix',
      'const M = mat2x2(1., 0., 0., 0.) * 2.; const I = vec2(1., 1.) / (vec2(1., 1.) * M);',
      'vec4(I, 0., 1.)',
      'I',
      [0.5, Infinity, 0, 1],
    ],
    [
      'a matrix built from a lifted vector',
      'const V = vec2(1., 0.) * 2.; const M = mat2x2(V, V); const I = vec2(1., 1.) / (M * vec2(1., -1.));',
      'vec4(I, 0., 1.)',
      'I',
      [Infinity, Infinity, 0, 1],
    ],
    [
      'the product of two matrices',
      'const A = mat2x2(1., 0., 0., 0.) * 2.; const B = A * A; const I = vec2(1., 1.) / (B * vec2(1., 1.));',
      'vec4(I, 0., 1.)',
      'I',
      [0.25, Infinity, 0, 1],
    ],
    [
      'the sum of two matrices',
      'const A = mat2x2(1., 0., 0., 0.) * 2.; const B = A + A; const I = vec2(1., 1.) / (B * vec2(1., 1.));',
      'vec4(I, 0., 1.)',
      'I',
      [0.25, Infinity, 0, 1],
    ],
    [
      'the transpose of a matrix',
      'const M = mat2x2(1., 0., 0., 0.) * 2.; const T = transpose(M); const I = vec2(1., 1.) / (T * vec2(0., 1.));',
      'vec4(I, 0., 1.)',
      'I',
      [Infinity, Infinity, 0, 1],
    ],
    [
      'the determinant of a matrix',
      'const M = mat2x2(1., 0., 0., 0.) * 2.; const D = determinant(M); const I = 1. / D;',
      'vec4(I, 0., 0., 1.)',
      'I',
      [Infinity, 0, 0, 1],
    ],
  ];
  for (const [label, consts, read, name, want] of cases) {
    it(`lifts the constant that reads ${label}`, () => {
      const { result } = bothTake(program(consts, read));
      expect(result.wgsl).toContain(`let _k_${name} = `);
      expect(result.wgsl).not.toMatch(new RegExp(`^const ${name}\\b`, 'm'));
      expect(result.glsl!.fragment).toContain(`_k_${name}`);
      expect((result.eval('fs', []) as number[]).map(Math.fround)).toEqual(want);
    });
  }
});

describe('a constant defined by matrix arithmetic that divides by a non-zero value', () => {
  it('keeps the module constant when no operation is refused', () => {
    const { result } = bothTake(
      program(
        'const M = mat2x2(1., 0., 0., 1.) * 2.; const I = vec2(1., 1.) / (M * vec2(1., 1.));',
        'vec4(I, 0., 1.)',
      ),
    );
    expect(result.wgsl).not.toContain('_k_');
    expect(result.eval('fs', [])).toEqual([0.5, 0.5, 0, 1]);
  });
});

describe('a module variable that reads a matrix constant (issue 2026)', () => {
  it('sets the variable at the start of the entry', () => {
    const { result } = bothTake(
      program(
        'const M = mat2x2(1., 0., 0., 0.) * 2.; let I = vec2(1., 1.) / (M * vec2(1., 1.));',
        'vec4(I, 0., 1.)',
      ),
    );
    expect(result.wgsl).not.toMatch(/^var<private> I[^;]*=/m);
    expect((result.eval('fs', []) as number[]).map(Math.fround)).toEqual([0.5, Infinity, 0, 1]);
  });
});
