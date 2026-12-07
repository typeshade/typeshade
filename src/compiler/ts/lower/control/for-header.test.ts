// Verifies: Rule 5.1, Rule 7.5 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'vitest';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const counter = (start: string, bound = 'n: u32'): string =>
  `"use typeshade";
export function t(${bound}, x: f32): f32 {
  let s = 0.0;
  for (let i = ${start}; i < n; i++) { s += x; }
  return s;
}`;

const FLOAT_AGAINST_U32 =
  'Type mismatch: cannot compare f32 and u32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).';
const I32_AGAINST_U32 =
  'Type mismatch: cannot compare i32 and u32 — WGSL has no implicit integer conversion. Cast one side: i32(…) or u32(…), e.g. a + i32(b).';

describe('a for counter read against a u32 bound', () => {
  it('refuses a counter written 1.5 as an f32 against a u32', () => {
    bothRefuse(counter('1.5'), 'TS8003', FLOAT_AGAINST_U32);
  });

  it('does not make a counter written 1.0 or 1e1 a u32', () => {
    for (const start of ['1.0', '1e1']) {
      bothRefuse(counter(start), 'TS8003', I32_AGAINST_U32);
    }
  });

  it('keeps an integer-written counter a u32 and a float-written one an f32 beside an f32 bound', () => {
    expect(bothTake(counter('1')).result.wgsl).toContain('var i: u32 = 1u');
    expect(bothTake(counter('1.0', 'n: f32')).result.wgsl).toContain('var i: f32 = 1.0');
  });
});
