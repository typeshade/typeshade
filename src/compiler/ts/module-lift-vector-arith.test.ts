// Verifies: Rule 7.4 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';

const program = (consts: string, read: string): string => `"use typeshade";
${consts}
@fragment export function fs(): vec4 { return ${read}; }
`;

describe('a constant defined by float arithmetic over an earlier constant (change 0169)', () => {
  const cases: [string, string, string, string, number[]][] = [
    [
      'a product',
      'const SIZE = vec3(4., 0., 4.); const STEP: vec3 = SIZE * 0.5; const Q = vec3(1., 2., 3.) / STEP;',
      'vec4(Q, 1.)',
      'Q',
      [0.5, Infinity, 1.5, 1],
    ],
    [
      'a sum',
      'const S = vec3(4., 0., 4.); const T = S + S; const Q = vec3(1.) / T;',
      'vec4(Q, 1.)',
      'Q',
      [0.125, Infinity, 0.125, 1],
    ],
    [
      'a remainder',
      'const S = vec3(4., 0., 4.); const T = S * 0.5; const Q = vec3(1.) % T;',
      'vec4(Q, 1.)',
      'Q',
      [1, NaN, 1, 1],
    ],
    [
      'an overflow in f32',
      'const E = vec2(3e38); const F = E * 0.5; const G = F * 10.;',
      'vec4(G, 0., 1.)',
      'G',
      [Infinity, Infinity, 0, 1],
    ],
  ];
  for (const [label, consts, read, name, want] of cases) {
    it(`lifts the constant that reads ${label}`, () => {
      const { result } = bothTake(program(consts, read));
      expect(result.wgsl).toContain(`let _k_${name} = `);
      expect(result.wgsl).not.toMatch(new RegExp(`^const ${name}\\b`, 'm'));
      expect((result.eval('fs', []) as number[]).map(Math.fround)).toEqual(want);
    });
  }
});

describe('the lifted name of a constant is an identifier (change 0169)', () => {
  it('gives `$x`, `_x` and `x_` three valid names', () => {
    const { result } = bothTake(
      program(
        'const $x: f32 = sqrt(-1.); const _x: f32 = 1. / 0.; const x_: f32 = -1. / 0.;',
        'vec4($x, _x, x_, 1.)',
      ),
    );
    const lifted = [...result.wgsl!.matchAll(/let (_k_\w*)/g)].map((m) => m[1]!);
    expect(new Set(lifted).size).toBe(3);
    for (const name of lifted) expect(name).toMatch(/^[A-Za-z_]\w*$/);
    expect(result.wgsl).not.toContain('$');
    expect(`${result.glsl?.vertex ?? ''}${result.glsl?.fragment ?? ''}`).not.toContain('$');
    expect(result.eval('fs', [])).toEqual([NaN, Infinity, -Infinity, 1]);
  });
});
