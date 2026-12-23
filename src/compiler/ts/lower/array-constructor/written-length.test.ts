// Verifies: Rule 8.14
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const CONSTANTS = `const A = 4;
const B = 3;
const TWICE = A * 2;
const TYPED: u32 = 12;
let written = 4;
namespace LIMITS {
  export const a: u32 = 9;
  export namespace Inner { export const c = 2; }
}
namespace LIMITS { export const b: u32 = 12; }
`;

const program = (initializer: string): string =>
  `"use typeshade";
${CONSTANTS}class S { p = ${initializer}; }
export function f(i: u32): f32 { const s = new S(); written = 5; return s.p[i]; }
`;

describe('the length of a class field with no written type', () => {
  it.each([
    ['A', 4],
    ['TYPED', 12],
    ['TWICE', 8],
    ['A * B + 1', 13],
    ['(A + B) * 2', 14],
    ['TYPED - B', 9],
    ['TYPED / B', 4],
    ['TYPED % 5', 2],
    ['LIMITS.a', 9],
    ['LIMITS.a + LIMITS.b', 21],
    ['LIMITS.Inner.c', 2],
  ])('is the value of %s', (length, size) => {
    for (const form of [`new Array(${length}).fill(0.)`, `new Float32Array(${length})`]) {
      const halves = bothTake(program(form));
      expect(halves.hover('p = new')).toContain(`array<f32, ${String(size)}>`);
    }
  });

  it('reads a name in the namespace of the class before the file', () => {
    const halves = bothTake(`"use typeshade";
const N = 2;
namespace L {
  const N = 5;
  export class S { p = new Array(N).fill(0.); }
}
export function f(i: u32): f32 { const s = new L.S(); return s.p[i] + f32(N); }
`);
    expect(halves.hover('p = new')).toContain('array<f32, 5>');
  });

  it.each(['written', 'A / B', 'B - A', 'TYPED - 13', '300000 * 300000'])(
    'is not read from %s',
    (length) => {
      const form = `new Array(${length}).fill(0.)`;
      bothRefuse(
        program(form),
        'TS8010',
        `Field "p" on "S" needs a type, which "${form}" does not name. Write "p: T = ...".`,
      );
    },
  );
});
