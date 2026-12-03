// Verifies: Rule 12.6 (docs/language-design.md; traced in reqs/).

import { describe, it } from 'vitest';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { TS_CODES } from './codes.js';

const fs = (body: string, consts = ''): string => `"use typeshade"
${consts}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  let y: f32 = uv.x
  ${body}
  return vec4(y, 0., 0., 1.)
}
`;

const T = TS_CODES.TYPE_MISMATCH;

const NOT_SUPPORTED =
  'A module constant with such a call is not supported yet. The call compiles inside a ' +
  'function, where it is evaluated when the shader runs.';

const outside = (text: string, fn: string, why: string): string =>
  `"${text}" is outside the domain of ${fn}: ${why}. ${NOT_SUPPORTED}`;

const past = (text: string, value: string): string =>
  `"${text}" is about ${value}, outside the range of f32 (about ±3.4e38), and there is no ` +
  'wider type here for it to take.';

describe('a module constant with a call outside its domain is refused (decision D12)', () => {
  const refuse = (initializer: string, sentence: string, consts = ''): void => {
    bothRefuse(fs('y = y + K', `${consts}const K: f32 = ${initializer}`), T, sentence);
  };

  it('refuses sqrt(-1.), an operator and a vector component', () => {
    refuse('sqrt(-1.)', outside('sqrt(-1.)', 'sqrt', '-1 is below 0'));
    refuse('(-2.) ** 0.5', outside('(-2.) ** 0.5', '**', 'the base -2 is below 0'));
    refuse(
      '(vec2(-2., 2.) ** vec2(2.)).x',
      outside('vec2(-2., 2.) ** vec2(2.)', '**', 'in .x, the base -2 is below 0'),
    );
  });

  it('refuses Math.pow, with a value that has a finite answer and without one', () => {
    refuse('Math.pow(-2., 2.)', outside('Math.pow(-2., 2.)', 'Math.pow', 'the base -2 is below 0'));
    refuse(
      'Math.pow(-2., 0.5)',
      outside('Math.pow(-2., 0.5)', 'Math.pow', 'the base -2 is below 0'),
    );
  });

  it('refuses a nested call, with the sentence of the inner call', () => {
    refuse('1. + sqrt(-1.)', outside('sqrt(-1.)', 'sqrt', '-1 is below 0'));
  });

  it('refuses a call through another module constant', () => {
    refuse(
      'Math.sqrt(L)',
      outside('Math.sqrt(L)', 'Math.sqrt', '-4 is below 0'),
      'const L: f32 = -4.\n',
    );
  });

  it('refuses smoothstep with two equal edges', () => {
    refuse(
      'smoothstep(1., 1., 0.5)',
      outside('smoothstep(1., 1., 0.5)', 'smoothstep', 'the low and the high edge are both 1'),
    );
  });
});

describe('a module variable with a call outside its domain is refused (decision D26)', () => {
  const program = (initializer: string): string => `"use typeshade"
let v: f32 = ${initializer}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  return vec4(v, uv.x, 0., 1.)
}
`;
  const sentence = (text: string, fn: string, why: string): string =>
    `"${text}" is outside the domain of ${fn}: ${why}. A module variable with such a call is ` +
    'not supported yet. The call compiles inside a function, where it is evaluated when the ' +
    'shader runs.';

  it('refuses sqrt, smoothstep and an operator', () => {
    bothRefuse(program('sqrt(-1.)'), T, sentence('sqrt(-1.)', 'sqrt', '-1 is below 0'));
    bothRefuse(
      program('smoothstep(1., 1., 0.5)'),
      T,
      sentence('smoothstep(1., 1., 0.5)', 'smoothstep', 'the low and the high edge are both 1'),
    );
    bothRefuse(
      program('(-2.) ** 0.5'),
      T,
      sentence('(-2.) ** 0.5', '**', 'the base -2 is below 0'),
    );
  });

  it('takes sqrt(4.)', () => {
    bothTake(program('sqrt(4.)'));
  });
});

describe('the range sentence stays, in a function and at module scope (decision D9)', () => {
  it('refuses each program', () => {
    bothRefuse(fs('y = 10. ** 40.'), T, past('10. ** 40.', '1e+40'));
    bothRefuse(
      fs('y = y + Math.pow(1e19, 2.) * 10.'),
      T,
      past('Math.pow(1e19, 2.) * 10.', '1e+39'),
    );
    bothRefuse(fs('y = exp(89.)'), T, past('exp(89.)', '4.49e+38'));
    bothRefuse(fs('y = exp2(128.)'), T, past('exp2(128.)', '3.4e+38'));
    bothRefuse(fs('y = y + K', 'const K: f32 = exp(100.)'), T, past('exp(100.)', '2.69e+43'));
  });
});
