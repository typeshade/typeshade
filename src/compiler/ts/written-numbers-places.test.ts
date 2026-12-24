// Verifies: Rule 5.6 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { emitted, placesOf, take, valuesOf, type Place } from '../../testing/written-places.js';

const r = Math.fround;

function f32Has(place: Place, js: number): void {
  const halves = take(place);
  const values = valuesOf(halves);
  expect(values.f32).toBe(r(js));
  expect(r(values.f64 as number)).toBe(r(js));
}

function f64Has(place: Place, js: number): void {
  expect(valuesOf(take(place))).toEqual({ f32: js, f64: js });
}

const EXPRESSIONS = [
  ['floor(0.7 / 0.1)', Math.floor(0.7 / 0.1)],
  ['0.1 ** 2', 0.1 ** 2],
  ['floor(Math.cbrt(64.))', Math.floor(Math.cbrt(64))],
] as const;

for (const [expr, js] of EXPRESSIONS) {
  describe(`${expr} in each place`, () => {
    it.each(placesOf(expr, 'f32'))('in $name of f32', (place) => {
      f32Has(place, js);
      const { wgsl, glsl } = emitted(take(place));
      expect(wgsl + glsl).not.toMatch(/floor\(|pow\(/);
    });

    it.each(placesOf(expr, 'f64'))('in $name of f64', (place) => f64Has(place, js));
  });
}

describe('a name for a number past the range of f32 stands for that number', () => {
  const decls = 'const X = 3e38 * 10.;\n';
  const big = 3e38 * 10;
  const want = big / 10;

  it.each(placesOf('X / 10.', 'f32', decls))('in $name of f32', (place) => f32Has(place, want));

  it.each(placesOf('X / 10.', 'f64', decls))('in $name of f64', (place) => f64Has(place, want));
});
