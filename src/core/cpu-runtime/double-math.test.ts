import { describe, expect, it } from 'bun:test';
import { BUILTINS } from '../cpu-runtime.js';

const cbrt = (x: number): number => BUILTINS.f64Cbrt!(x) as number;
const log10 = (x: number): number => BUILTINS.f64Log10!(x) as number;

function unitInLastPlace(x: number): number {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, Math.abs(x));
  view.setBigUint64(0, view.getBigUint64(0) + 1n);
  return view.getFloat64(0) - Math.abs(x);
}

const FIXED = Array.from(
  { length: 200 },
  (_, i) => (i % 2 === 0 ? 1 : -1) * (1 + i * 0.0137) * 10 ** ((i % 41) - 20),
);

describe('the cube root of a double', () => {
  it.each([0.001, 0.008, 0.027, 1000])('is that of JavaScript for the cube %d', (x) => {
    expect(Math.abs(cbrt(x) - Math.cbrt(x))).toBeLessThanOrEqual(unitInLastPlace(Math.cbrt(x)));
  });

  it('is 0.1 for 0.001, so ten times it reaches 1', () => {
    expect(cbrt(0.001)).toBe(0.1);
    expect(Math.floor(cbrt(0.001) * 10)).toBe(1);
  });

  it('is within one unit in the last place for 200 fixed numbers', () => {
    const far = FIXED.filter(
      (x) => Math.abs(cbrt(x) - Math.cbrt(x)) > unitInLastPlace(Math.cbrt(x)),
    );
    expect(far).toEqual([]);
  });
});

describe('the base-10 logarithm of a double', () => {
  it('is exact for each power of ten from 1e-30 to 1e30', () => {
    const powers = Array.from({ length: 61 }, (_, i) => i - 30);
    expect(powers.map((k) => log10(Number(`1e${k}`)))).toEqual(powers);
  });
});
