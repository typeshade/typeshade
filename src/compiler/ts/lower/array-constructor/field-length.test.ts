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
namespace Dotted.Name { export const d = 6; }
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
    ['TYPED / 5', 2],
    ['TYPED % 5', 2],
    ['B - A + 6', 5],
    ['1 << B', 8],
    ['LIMITS.a', 9],
    ['LIMITS.a + LIMITS.b', 21],
    ['LIMITS.Inner.c', 2],
    ['Dotted.Name.d', 6],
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

  it('reads an exported name of another block of the same namespace', () => {
    const halves = bothTake(`"use typeshade";
const N = 2;
namespace L { export const N = 5; }
namespace L { export class S { p = new Array(N).fill(0.); } }
export function f(i: u32): f32 { const s = new L.S(); return s.p[i] + f32(N); }
`);
    expect(halves.hover('p = new')).toContain('array<f32, 5>');
  });

  it.each(['class L { x: f32 = 0.; }', 'function L(): f32 { return 1.; }', 'enum L { q = 1 }'])(
    'reads a namespace that merges with %s',
    (merged) => {
      const halves = bothTake(`"use typeshade";
${merged}
namespace L { export const a = 3; }
class S { p = new Array(L.a).fill(0.); }
export function f(i: u32): f32 { const s = new S(); return s.p[i]; }
`);
      expect(halves.hover('p = new')).toContain('array<f32, 3>');
    },
  );

  it('is computed once for each constant of a chain', () => {
    const links = Array.from({ length: 40 }, (_, i) => `const a${i + 1} = a${i} + a${i};`);
    const halves = bothTake(`"use typeshade";
const a0 = 0;
${links.join('\n')}
class S { p = new Array(a40 + 4).fill(0.); }
export function f(i: u32): f32 { const s = new S(); return s.p[i]; }
`);
    expect(halves.hover('p = new')).toContain('array<f32, 4>');
  });

  it('sizes the array of each target and of the CPU', () => {
    const { result } = bothTake(`"use typeshade";
${CONSTANTS}class S {
  p = new Array(A * B + 1).fill(2.);
  q = new Float32Array(LIMITS.a);
  bump(i: u32): f32 { this.p[i] += 3.; this.q[i] = this.p[i]; return this.p[i] + this.q[i]; }
}
export function f(): f32 { const s = new S(); written = 5; return s.bump(8) + s.p[12]; }
`);
    expect(result.wgsl).toContain('array<f32, 13>');
    expect(result.wgsl).toContain('array<f32, 9>');
    expect(result.eval('f', [])).toBe(12);
  });

  it.each(['written', 'A / B', 'B - A', 'TYPED - 13', 'A / 0', '300000 * 300000'])(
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
