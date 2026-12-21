import { describe, it } from 'bun:test';
import { bothRefuse } from '../../testing/both-halves.js';

const SENTENCE = 'Unknown identifier "albdo". Did you mean "albedo"?';

describe('a value parameter is a candidate where the body block does not hold it', () => {
  it('offers the first parameter to the default of a later parameter', () => {
    bothRefuse(
      `"use typeshade";
function g(albedo: f32, b: f32 = albdo): f32 {
  return b;
}
export function t(x: f32): f32 {
  return g(x);
}
`,
      'TS8022',
      SENTENCE,
    );
  });

  it('offers the parameter of the enclosing function to an arrow with an expression body', () => {
    bothRefuse(
      `"use typeshade";
export function t(albedo: f32): f32 {
  const f = (y: f32) => albdo + y;
  return f(1.0);
}
`,
      'TS8022',
      SENTENCE,
    );
  });
});
