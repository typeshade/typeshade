// Verifies: Rule 3.2, Rule 6.3, Rule 12.7
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';

const inTwoBlocks = (first: string, second: string, read: string): string => `"use typeshade";
function h(a: f32): f32 { return a * 5.; }
function k(a: f32): f32 { return a * 7.; }
namespace N { ${first} export function p(x: f32): f32 { return ${read}; } }
namespace N { ${second} export function q(x: f32): f32 { return ${read}; } }
export function f(x: f32): f32 { return N.p(x) * 100. + N.q(x); }
`;

describe('a pattern in one of two blocks of a namespace that keep a name apart (issue #3337)', () => {
  it.each([
    ['two patterns', 'const { A } = { A: 2. };', 'const { A } = { A: 3. };', 'A', 203],
    ['a pattern and a constant', 'const { A } = { A: 2. };', 'const A = 3.;', 'A', 203],
    ['parts of values', 'const { x: A } = vec2(2., 9.);', 'const [, A] = [9., 3.];', 'A', 203],
    ['functions', 'const { h: g } = { h };', 'const { k: g } = { k };', 'g(x)', 1014],
  ])('gives each block its own name: %s', (_, first, second, read, value) => {
    expect(bothTake(inTwoBlocks(first, second, read)).result.eval('f', [2])).toBe(value);
  });

  it('reads the exported member, and not the private one of the other block', () => {
    const top =
      'namespace N { const A = 2.; export function p(): f32 { return A; } }\n' +
      'namespace N { export const A = 3.; }\n';
    const read = 'return p() * 10. + A;';
    const inModule = `${top}const { A, p } = N;\nexport function f(x: f32): f32 { ${read} }`;
    const inFunction = `${top}export function f(x: f32): f32 { const { A, p } = N; ${read} }`;
    for (const source of [inModule, inFunction])
      expect(bothTake(`"use typeshade";\n${source}\n`).result.eval('f', [2])).toBe(23);
  });
});
