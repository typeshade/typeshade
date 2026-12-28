// Verifies: Rule 6.12

import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';

const HEAD = `"use typeshade";
@pure declare function p(x: f32): f32;
declare function u(x: f32): f32;
declare const e: extern<f32>;
declare const t: texture_2d<f32>;
declare const s: sampler;
`;

const fragment = (body: string, functions = ''): string => `${HEAD}${functions}
@fragment
export function fs(q: location<0, vec2>): vec4 {
  ${body}
}
`;

const wgslOf = (source: string): string => {
  const text = bothTake(source, {
    allowedWarnings: ['Backend emit failed: the module needs host symbols'],
  }).result.wgsl!;
  return text.slice(text.indexOf('@fragment'));
};

const beforeFirstReturn = (wgsl: string, derivative: string): void => {
  expect(wgsl).toContain(derivative);
  expect(wgsl.indexOf(derivative)).toBeLessThan(wgsl.indexOf('return'));
  expect(wgsl.indexOf(derivative)).toBeLessThan(wgsl.indexOf('if ('));
};

const refusal =
  'dpdx() is reached after a return taken under "q" (a fragment input at @location(0)), which ' +
  "WGSL's derivative_uniformity rule refuses: it differences neighbouring invocations, and one " +
  'that did not run has no value to difference against. The compiler could not compute it ' +
  'before the return: its operand reads "e", which a function the host supplies can write, and ' +
  'such a call runs in between. Compute the value it differences before the return, call dpdx() ' +
  'there, and use the result inside.';

const DPDX = 'dpdx((e * q.y))';
const AFTER = 'return vec4(dpdx(e * q.y));';

describe('a derivative of a host global that a marked call does not stop', () => {
  const MOVED: readonly (readonly [string, string, string?])[] = [
    ['in the condition of the branch', `if (q.x * p(1.) > 0.) { return vec4(1.); }\n  ${AFTER}`],
    [
      'in an arm before a second return',
      `if (p(1.) > 0.) { return vec4(3.); }\n  if (q.x > 0.) { return vec4(1.); }\n  ${AFTER}`,
    ],
    [
      'through a function of the file',
      `if (q.x * twice(1.) > 0.) { return vec4(1.); }\n  ${AFTER}`,
      'function twice(x: f32): f32 { return p(x) + p(x + 1.); }\n',
    ],
    ['before the branch', `const a = p(1.);\n  if (q.x * a > 0.) { return vec4(1.); }\n  ${AFTER}`],
    [
      'in the header of a loop that returns',
      `for (let i = 0; f32(i) < p(1.); i++) { if (q.x > 0.) { return vec4(1.); } }\n  ${AFTER}`,
    ],
  ];

  for (const [name, body, functions] of MOVED) {
    it(`moves it past a marked call ${name}`, () => {
      beforeFirstReturn(wgslOf(fragment(body, functions)), DPDX);
    });
  }

  it('moves an implicit-LOD sample past a marked call', () => {
    const wgsl = wgslOf(
      fragment('if (q.x * p(1.) > 0.) { return vec4(1.); }\n  return textureSample(t, s, q * e);'),
    );
    beforeFirstReturn(wgsl, 'dpdx(');
    beforeFirstReturn(wgsl, 'dpdy(');
    expect(wgsl).toContain('textureSampleGrad(t, s, ');
  });

  const REFUSED: readonly (readonly [string, string, string?])[] = [
    [
      'beside a marked one',
      `if (q.x > 0.) { return vec4(1.); }\n  const a = p(1.) * u(1.);\n  return vec4(dpdx(e * q.y) + a);`,
    ],
    [
      'after the branch that holds a marked one',
      `if (q.x * p(1.) > 0.) { return vec4(1.); }\n  const a = u(1.);\n  return vec4(dpdx(e * q.y) + a);`,
    ],
    [
      'through a function of the file that also calls a marked one',
      `if (q.x > 0.) { return vec4(1.); }\n  const a = both(1.);\n  return vec4(dpdx(e * q.y) + a);`,
      'function both(x: f32): f32 { return p(x) + u(x); }\n',
    ],
  ];

  const inLoop = (cond: string, step: string): string =>
    `let r = 0.;\n  for (let i = 0; i < 3; i++) {\n    if (${cond}) { break; }\n    ${step}\n  }\n  return vec4(r);`;
  const READS_THEN_CALLS =
    'function g(x: f32): f32 { const d = dpdx(e * x); const a = u(1.); return d + a; }\n';

  it.each([
    ['a marked condition', 'q.x * p(1.) > f32(i)', 'r += g(q.y);', READS_THEN_CALLS],
    ['a plain condition', 'q.x > f32(i)', 'r += g(q.y);', READS_THEN_CALLS],
    [
      'a second function',
      'q.x > f32(i)',
      'r += k(q.y);',
      `${READS_THEN_CALLS}function k(x: f32): f32 { return g(x); }\n`,
    ],
    ['the loop body itself', 'q.x * p(1.) > f32(i)', 'r += dpdx(e * q.y); r += u(1.);', ''],
    [
      'an inner loop',
      'q.x > 9.',
      'for (let j = 0; j < 3; j++) { if (q.x > f32(j)) { break; } r += g(q.y); }',
      READS_THEN_CALLS,
    ],
  ])(
    'refuses it out of a loop whose next turn reads what the unmarked call wrote: %s',
    (_, cond, step, functions) => {
      const { compiler, editor } = bothHalves(fragment(inLoop(cond, step), functions));
      expect(compiler).toHaveLength(1);
      expect(compiler[0]).toContain('typeshade TS8052: ');
      expect(compiler[0]).toContain(
        'its operand reads "e", which a function the host supplies can write',
      );
      expect(editor).toEqual(compiler);
    },
  );

  it.each([
    [
      'with no host global in the operand',
      'function g(x: f32): f32 { const d = dpdx(x); return d + u(1.); }\n',
      '',
      'r += g(q.y);',
    ],
    [
      'of a copy taken before the loop',
      'function g(x: f32, c: f32): f32 { const d = dpdx(c * x); return d + u(1.); }\n',
      'const c = e;\n  ',
      'r += g(q.y, c);',
    ],
  ])('moves it out of a loop that calls an unmarked function: %s', (_, functions, before, step) => {
    const wgsl = wgslOf(fragment(`${before}${inLoop('q.x > f32(i)', step)}`, functions));
    expect(wgsl).toMatch(/dpdx\([^]*for \(/);
  });

  it('moves it out of a loop that calls a marked function only', () => {
    const functions =
      'function g(x: f32): f32 { const d = dpdx(e * x); const a = p(1.); return d + a; }\n';
    const wgsl = wgslOf(fragment(inLoop('q.x * p(1.) > f32(i)', 'r += g(q.y);'), functions));
    expect(wgsl).toMatch(/dpdx\(\(e \* [^)]*\)\);[^]*for \(/);
  });

  for (const [name, body, functions] of REFUSED) {
    it(`refuses it past an unmarked call ${name}`, () => {
      bothRefuse(fragment(body, functions), 'TS8052', refusal);
    });
  }
});
