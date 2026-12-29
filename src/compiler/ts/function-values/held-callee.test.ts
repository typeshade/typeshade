import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { TS_CODES } from '../codes.js';

const program = (declarations: string, body: string): string =>
  `"use typeshade";
${declarations}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  ${body}
}
`;

const maker = (result: string, body: string): string =>
  `function e<T extends f32 | vec2>(f: T): ${result} { ${body} }`;

const VALUE = 'return vec4(e(uv)(uv), 1., 1.);';
const WRONG_WRITE = 'let z: f32 = 1.; z = f;';
const NOT_A_SCALAR = 'Type mismatch: cannot assign vec2 to f32. Types must match.';
const HOLDER = 'interface Holder { g: (x: vec2) => vec2; }';
const WRITTEN = 'let q: f32 = 0.;';

describe('the errors of the function that makes a callee (OD-13)', () => {
  it.each([
    ['a write of its body', maker('(x: T) => T', `${WRONG_WRITE} return (x) => x * z;`), VALUE],
    [
      'a call of its result twice',
      maker('(x: T) => T', `${WRONG_WRITE} return (x) => x * z;`),
      'const g = e(uv); return vec4(e(uv)(uv) + g(uv) + e(uv)(uv), 1., 1.);',
    ],
    [
      'a call of a result of its result',
      maker('(x: T) => (y: T) => T', `${WRONG_WRITE} return (x) => (y) => x * y;`),
      'return vec4(e(uv)(uv)(uv), 1., 1.);',
    ],
    [
      'a field of its result',
      `${HOLDER}\n${maker('Holder', `${WRONG_WRITE} return { g: (x) => x * z };`)}`,
      'return vec4(e(uv).g(uv), 1., 1.);',
    ],
    [
      'a call that is a statement',
      `${WRITTEN}\n${maker('(x: T) => void', `${WRONG_WRITE} return (x) => { q = z; };`)}`,
      'e(uv)(uv); return vec4(q);',
    ],
  ])('are reported once: %s', (_, declarations, body) => {
    bothRefuse(program(declarations, body), TS_CODES.TYPE_MISMATCH, NOT_A_SCALAR);
  });

  it('are reported for the body of the function that it gives back', () => {
    bothRefuse(
      program(maker('(x: T) => T', 'return (x) => x * vec3(1.);'), VALUE),
      TS_CODES.TYPE_MISMATCH,
      'Type mismatch: cannot * vec2 and vec3. Vectors must have the same size.',
    );
    bothRefuse(
      program(maker('(x: T) => T', 'return (x) => length(x * 2.);'), VALUE),
      TS_CODES.TYPE_MISMATCH,
      'Function "e_vec2_value" returns vec2 where its calls use it and f32 at a "return"; a function returns one type (Rule 8.19): make them agree, or write the return type.',
    );
  });

  it.each([
    ['a value', maker('(x: T) => T', 'return (x) => x * f;'), VALUE],
    [
      'a write that fits the instance',
      maker('(x: T) => T', `${WRONG_WRITE} return (x) => x * z;`),
      'return vec4(e(uv.x)(uv.y));',
    ],
    [
      'a statement',
      `${WRITTEN}\n${maker('(x: f32) => void', 'return (x) => { q = x; };')}`,
      'e(uv)(uv.x); return vec4(q);',
    ],
  ])('are none for a right program: %s', (_, declarations, body) => {
    const { result } = bothTake(program(declarations, body));
    expect(result.diagnostics).toEqual([]);
  });
});
