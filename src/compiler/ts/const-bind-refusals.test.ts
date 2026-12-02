// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, it } from 'vitest';
import { bothRefuse } from '../../testing/both-halves.js';
import { TS_CODES } from './codes.js';

const fs = (body: string): string => `"use typeshade"
@fragment export function fs(uv: location<0, vec2>): vec4 {
  let y: f32 = uv.x
  ${body}
  return vec4(y, 0., 0., 1.)
}
`;

const T = TS_CODES.TYPE_MISMATCH;

const range = (text: string, value: string): string =>
  `"${text}" is about ${value}, outside the range of f32 (about ±3.4e38), and there is no ` +
  'wider type here for it to take.';

const ZERO = (divisor: string): string =>
  `Division by zero: "${divisor}" is 0 on every invocation. WGSL refuses it and GLSL ES 3.00 ` +
  'leaves it undefined.';

describe('the refusals that stay after the pass binds a constant operand (Rule 11.27)', () => {
  it('the range sentence: exp(100.) and 3e38 * 10.', () => {
    bothRefuse(fs('y = exp(100.)'), T, range('exp(100.)', '2.69e+43'));
    bothRefuse(fs('y = 3e38 * 10.'), T, range('3e38 * 10.', '3e+39'));
  });

  it('a division by a constant zero, float and integer', () => {
    bothRefuse(fs('y = 1. / 0.'), T, ZERO('0.'));
    bothRefuse(fs('y = y + f32(i32(uv.x) / 0)'), T, ZERO('0'));
  });

  it('a shift amount outside 0 to 31', () => {
    bothRefuse(
      fs('y = f32(u32(uv.x) << 32)'),
      T,
      'A shift amount must be between 0 and 31, got 32: a 32-bit integer has no bit to shift into.',
    );
  });

  it('a clamp with crossed constant bounds', () => {
    bothRefuse(
      fs('y = clamp(y, 2., 1.)'),
      T,
      'Crossed clamp bounds: the low bound 2. is above the high bound 1. on every invocation. ' +
        'WGSL refuses the pair when both are constant, and GLSL ES 3.00 leaves the result ' +
        'undefined. Swap them, or write min(max(y, 2.), 1.) for the answer a crossed pair gives.',
    );
  });

  it('a constant index past the end of a vector: TS8016', () => {
    bothRefuse(
      fs('y = vec2(1., y)[2]'),
      TS_CODES.INDEX_OOB,
      'Index 2 is out of range for length 2.',
    );
  });

  it('a class D call written in the entry, until the front-end refusal goes: sqrt(-1.)', () => {
    bothRefuse(
      fs('y = sqrt(-1.)'),
      T,
      '"sqrt(-1.)" is outside the domain of sqrt: -1 is below 0. WGSL evaluates a call whose ' +
        'arguments are all constant when it creates the shader, and refuses this one. It has no ' +
        'value to write; change the argument.',
    );
  });
});
