// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'vitest';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { LEVELS } from '../../testing/direct-form.js';
import { emitModuleAt } from '../../core/backends/wgsl.js';
import { compileModule } from '../../core/oracle.js';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { TS_CODES } from './codes.js';

const fs = (body: string): string => `"use typeshade"
@fragment export function fs(uv: location<0, vec2>): vec4 {
  let y: f32 = uv.x
  ${body}
  return vec4(y, 0., 0., 1.)
}
`;

const T = TS_CODES.TYPE_MISMATCH;

const ZERO = (divisor: string): string =>
  `Division by zero: "${divisor}" is 0 on every invocation. WGSL refuses it and GLSL ES 3.00 ` +
  'leaves it undefined.';

describe('the forms that compile since change 0168 (Rule 11.27)', () => {
  const cases: [string, string, number][] = [
    ['y = exp(100.)', 'exp(_c', Math.exp(100)],
    ['y = 3e38 * 10.', '* 10.0)', 3e39],
    ['y = 1. / 0.', '/ 0.0)', Infinity],
    ['y = f32(i32(uv.x) / 0)', 'f32(i32(uv.x))', 3],
    ['y = f32(u32(uv.x) << 32)', 'u32(uv.x)', 3],
    ['y = clamp(y, 2., 1.)', 'min(max(y, 2.0), 1.0)', 1],
  ];

  it('takes each form in both halves, at O0, O1 and O2, with the oracle value', () => {
    for (const [body, wgsl, want] of cases) {
      const halves = bothTake(fs(body));
      for (const level of LEVELS) {
        expect(emitModuleAt(halves.result.module, level), `${body} ${level}`).toContain(wgsl);
      }
      const tree = compileModule(halves.result.module, { gpuStubs: true }).fns.fs!([3, 0.5]);
      const js = compileModuleJs(halves.result.module, { gpuStubs: true }).fns.fs!([3, 0.5]);
      expect((tree as number[])[0], body).toBe(want);
      expect((js as number[])[0], body).toBe(want);
    }
  });

  it('refuses a compound division by a constant zero, in both halves', () => {
    bothRefuse(fs('y /= 0.'), T, ZERO('0.'));
    bothRefuse(fs('y %= 0.'), T, ZERO('0.'));
  });
});

describe('the refusals that stay after the pass binds a constant operand (Rule 11.27)', () => {
  it('a constant index past the end of a vector: TS8016', () => {
    bothRefuse(
      fs('y = vec2(1., y)[2]'),
      TS_CODES.INDEX_OOB,
      'Index 2 is out of range for length 2.',
    );
  });
});
