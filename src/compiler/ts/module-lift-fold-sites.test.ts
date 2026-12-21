// Verifies: Rule 7.4 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';

const LIFTED = ['const K: f32 = sqrt(-1.);', 'const K: f32 = 1. / 0.;'];

const entry = (module: string, body: string): string => `"use typeshade";
${module}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  let s: f32 = 0.;
  let a: array<f32, 4> = array<f32, 4>(1., 2., 3., 4.);
${body}
  return vec4(s, 0., 0., 1.);
}
`;

const switchOn = (c: string): string =>
  `  switch (i32(uv.x)) { case ${c}: { s = 1.; break; } default: { s = 2.; break; } }`;

const SWITCH_REFUSAL = 'switch case must be an integer constant: a literal or a module const.';

describe('a front-end fold does not read the value of a lifted scalar constant (change 0169)', () => {
  for (const module of LIFTED) {
    for (const c of ['i32(K)', 'i32(K) + 1']) {
      it(`refuses \`case ${c}\` with ${module}`, () => {
        bothRefuse(entry(module, switchOn(c)), 'TS8017', SWITCH_REFUSAL);
      });
    }

    const readAtRunTime: [string, string][] = [
      ['a loop bound', '  for (let i = 0; i < i32(K); i++) { s += 1.; }'],
      ['an index', '  s = a[i32(K)];'],
      ['a shift', '  let n: u32 = u32(uv.x);\n  s = f32(n << u32(K));'],
      ['a divisor', '  let n: i32 = i32(uv.x);\n  s = f32(n / i32(K));'],
      ['a vector index', '  let q = vec3<f32>(1., 2., 3.);\n  s = q[i32(K)];'],
      ['a loop start', '  for (let i = i32(K); i < 4; i++) { s += 1.; }'],
    ];
    for (const [site, body] of readAtRunTime) {
      it(`keeps ${site} at run time with ${module}`, () => {
        const { result } = bothTake(entry(module, body));
        expect(result.wgsl).toMatch(/let _k_K = /);
        expect(result.wgsl).toMatch(/[iu]32\(_k_K\)/);
        expect(result.wgsl).not.toMatch(/^const K\b/m);
      });
    }
  }

  it('reads a local constant of the same value the same way', () => {
    bothRefuse(
      entry('', `  const K: f32 = sqrt(-1.);\n${switchOn('i32(K)')}`),
      'TS8017',
      SWITCH_REFUSAL,
    );
  });

  it('keeps the case label of an integer constant whose call gives zero', () => {
    const { result } = bothTake(entry('const N: i32 = min(i32(0), 4);', switchOn('N')));
    expect(result.wgsl).toMatch(/case 0/);
  });
});
