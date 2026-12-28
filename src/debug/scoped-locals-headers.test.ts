// Verifies: Rule 3.2
import { describe, expect, it } from 'bun:test';
import { at, stops, UNKNOWN } from '../testing/debug-stops.js';

const ni = { bindings: { i: 9 } };
const nx = { bindings: { x: 9 } };

describe('a function written inside a loop sees the name its loop header declares (Rule 3.2)', () => {
  it('reads the counter of its own trip, not the uniform of that name', () => {
    const got = stops(
      `declare const i: uniform<f32>;
export function f(a: f32): f32 {
  let s = i;
  for (let i: i32 = 0; i < 2; i++) {
    const g = (v: f32): f32 => {
      const t = v + f32(i);
      return t; // A
    };
    s += g(a);
  }
  return s; // E
}`,
      { watch: ['i'], session: ni },
    );
    expect(at(got)).toEqual([
      ['A', { i: 0, v: 2, t: 2 }, { i: 0 }],
      ['A', { i: 1, v: 2, t: 3 }, { i: 1 }],
      ['E', { a: 2, s: 14 }, { i: 9 }],
    ]);
  });

  it('a counter the function does not read hides the uniform and gives no value', () => {
    const got = stops(
      `declare const i: uniform<f32>;
export function f(a: f32): f32 {
  let s = i;
  for (let i: i32 = 0; i < 1; i++) {
    const g = (v: f32): f32 => {
      const t = v + 1.;
      return t; // A
    };
    s += g(a) + f32(i); // B
  }
  return s;
}`,
      { watch: ['i'], session: ni },
    );
    expect(at(got)).toEqual([
      ['B', { a: 2, s: 9, i: 0 }, { i: 0 }],
      ['A', { v: 2, t: 3 }, { i: UNKNOWN('i') }],
    ]);
  });

  it('a for...of name is read in the function, and hides the uniform where it is not', () => {
    const got = stops(
      `declare const x: uniform<f32>;
export function f(a: f32): f32 {
  const xs: array<f32, 2> = [1., 2.];
  let s = x;
  for (const x of xs) {
    const g = (v: f32): f32 => {
      const t = v + x;
      return t; // A
    };
    const h = (v: f32): f32 => {
      const t = v + 1.;
      return t; // B
    };
    s += g(a) + h(a);
  }
  return s; // E
}`,
      { session: nx },
    );
    expect(at(got)).toEqual([
      ['A', { x: 1, v: 2, t: 3 }, { x: 1 }],
      ['B', { v: 2, t: 3 }, { x: UNKNOWN('x') }],
      ['A', { x: 2, v: 2, t: 4 }, { x: 2 }],
      ['B', { v: 2, t: 3 }, { x: UNKNOWN('x') }],
      ['E', { a: 2, xs: [1, 2], s: 22, _i: 2 }, { x: 9 }],
    ]);
  });

  it('a callback reads the for...of name over an outer local of that name', () => {
    const got = stops(
      `export function f(a: f32): f32 {
  const xs: array<f32, 2> = [1., 2.];
  const x = 50.;
  let s = x;
  for (const x of xs) {
    xs.forEach((v) => {
      s += v * x; // A
    });
  }
  return s; // E
}`,
      { watch: ['x', 'v'] },
    );
    expect(got.map((s) => [s.mark, s.frames[0]!.x, s.watch])).toEqual([
      ['A', 1, { x: 1, v: 1 }],
      ['A', 1, { x: 1, v: 2 }],
      ['A', 2, { x: 2, v: 1 }],
      ['A', 2, { x: 2, v: 2 }],
      ['E', 50, { x: 50, v: UNKNOWN('v') }],
    ]);
  });

  it('a linked program names a for...of name as its file writes it in a callback', () => {
    const lib = `"use typeshade";
const h: f32 = 6.;
export function g(x: f32): f32 { return x + h; }`;
    const readDocument = (f: string) => (f === 'lib/a.ts' ? lib : undefined);
    const got = stops(
      `import { g } from "../lib/a";
export function f(a: f32): f32 {
  const xs: array<f32, 2> = [1., 2.];
  let s = g(a);
  for (const h of xs) {
    xs.forEach((v) => {
      s += v * h; // A
    });
  }
  return s;
}`,
      {
        watch: ['h'],
        halves: { fileName: 'app/main.ts', compile: { readDocument } },
      },
    );
    expect(at(got)).toEqual([
      ['A', { s: 8, h: 1, v: 1 }, { h: 1 }],
      ['A', { s: 9, h: 1, v: 2 }, { h: 1 }],
      ['A', { s: 11, h: 2, v: 1 }, { h: 2 }],
      ['A', { s: 13, h: 2, v: 2 }, { h: 2 }],
    ]);
  });
});
