// Verifies: Rule 3.2
import { describe, expect, it } from 'bun:test';
import { NOT_YET, stops, UNKNOWN } from '../testing/debug-stops.js';

describe('a kernel pause names the binding in scope after its callbacks are inlined', () => {
  const kernel = () => ({ entry: 'k', args: [[1], [0]] });

  it('a shadow in an if body', () => {
    const got = stops(
      `export function k(a: array<f32>, out: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) {
    let x = a[i] + 1.;
    if (x > 0.) {
      let x = a[i] * 10.;
      out[i] = x; // A
    }
    out[i] += x; // B
  }
}`,
      kernel(),
    );
    expect(got.map((s) => [s.mark, s.frames[0]!['x'], s.watch])).toEqual([
      ['A', 10, { x: 10 }],
      ['B', 2, { x: 2 }],
    ]);
  });

  it('one callback inlined twice', () => {
    const got = stops(
      `export function k(a: array<f32>, out: array<f32>): void {
  let y = 100.;
  const sq = (v: f32, i: i32): void => {
    let y = v * 2. + out[i]; // P
    out[i] = out[i] + y; // A
  };
  a.forEach(sq);
  a.forEach(sq);
  y += 1.; // B
}`,
      { ...kernel(), watch: ['y', 'v'] },
    );
    expect(got.map((s) => [s.mark, s.watch])).toEqual([
      ['P', { y: NOT_YET('k', 'y'), v: 1 }],
      ['A', { y: 2, v: 1 }],
      ['P', { y: NOT_YET('k', 'y'), v: 1 }],
      ['A', { y: 4, v: 1 }],
      ['B', { y: 100, v: UNKNOWN('v') }],
    ]);
    expect(got.flatMap((s) => Object.keys(s.frames[0]!)).filter((n) => n.startsWith('y_'))).toEqual(
      [],
    );
  });
});
