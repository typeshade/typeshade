// Verifies: Rule 5.6 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { emitted, HEAD, valuesOf, written } from '../../testing/written-places.js';

const r = Math.fround;
const fract = (x: number): number => x - Math.floor(x);

const ROWS: readonly (readonly [string, 'f32' | 'i32', number])[] = [
  ['floor(0.7 / 0.1)', 'f32', Math.floor(0.7 / 0.1)],
  ['sqrt(4.35)', 'f32', Math.sqrt(4.35)],
  ['fract(4.35 * 100.)', 'f32', fract(4.35 * 100)],
  ['0.1 ** 2', 'f32', 0.1 ** 2],
  ['0.1 * 0.2', 'f32', 0.1 * 0.2],
  ['1.5 % 0.01', 'f32', 1.5 % 0.01],
  ['i32(4.35 * 100.)', 'i32', Math.trunc(4.35 * 100)],
  ['i32(floor(0.7 / 0.1))', 'i32', Math.trunc(Math.floor(0.7 / 0.1))],
];

const rounded = (type: 'f32' | 'i32', value: number): number => (type === 'f32' ? r(value) : value);

describe('each row of the first table of change 0216 has one value', () => {
  it.each(ROWS)('%s in a function', (expr, type, js) => {
    const halves = bothTake(`${HEAD}export function f(): ${type} { return ${expr}; }\n`);
    const want = rounded(type, js);
    const values = valuesOf(halves);
    expect(values.f32).toBe(want);
    expect(rounded(type, values.f64 as number)).toBe(want);
    const { wgsl, glsl } = emitted(halves);
    expect(rounded(type, written(wgsl, /return ([^;]+);/))).toBe(want);
    expect(rounded(type, written(glsl, /return ([^;]+);/))).toBe(want);
  });

  it.each(ROWS)('%s in a constant of its own type', (expr, type, js) => {
    const halves = bothTake(
      `${HEAD}const K: ${type} = ${expr};\nexport function f(): ${type} { return K; }\n`,
    );
    const want = rounded(type, js);
    const values = valuesOf(halves);
    expect(values.f32).toBe(want);
    expect(rounded(type, values.f64 as number)).toBe(want);
    const { wgsl, glsl } = emitted(halves);
    expect(rounded(type, written(wgsl, /const K: \w+ = ([^;]+);/))).toBe(want);
    expect(rounded(type, written(glsl, /const \w+ K = ([^;]+);/))).toBe(want);
  });

  it.each(ROWS)('%s in an f64 constant', (expr, type, js) => {
    const widened = type === 'f32' ? `f64(f32(${expr}))` : `f64(${expr})`;
    const halves = bothTake(
      `${HEAD}const K: f64 = ${widened};\nexport function f(): f64 { return K; }\n`,
    );
    const want = rounded(type, js);
    expect(valuesOf(halves)).toEqual({ f32: want, f64: want });
    const { wgsl, glsl } = emitted(halves);
    for (const [text, pair] of [
      [wgsl, /const K: vec2<f32> = vec2<f32>\(([^,]+), ([^)]+)\);/],
      [glsl, /const vec2 K = vec2\(([^,]+), ([^)]+)\);/],
    ] as const) {
      const [, hi, lo] = pair.exec(text)!;
      expect(Number(hi) + Number(lo)).toBe(want);
    }
  });
});

describe('100 nested calls over written numbers in a function compile', () => {
  it.each([
    ['sqrt', 'sqrt', Math.sqrt],
    ['Math.cbrt', 'Math.cbrt', Math.cbrt],
  ] as const)('%s', (_name, call, js) => {
    let source = '2.';
    let value = 2;
    for (let i = 0; i < 100; i++) {
      source = `${call}(${source})`;
      value = js(value);
    }
    const halves = bothTake(`${HEAD}export function f(): f32 { return ${source}; }\n`);
    expect(valuesOf(halves).f32).toBe(r(value));
    expect(r(written(emitted(halves).wgsl, /return ([^;]+);/))).toBe(r(value));
  });
});
