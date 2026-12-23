// Verifies: Rule 5.1, Rule 8.18 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { steppedResult } from '../../../testing/stepped-run.js';

const file = (...lines: string[]): string => ['"use typeshade";', ...lines].join('\n');

describe('a reduce that starts from a written number', () => {
  it('runs in f32 where its function takes one and gives one back, and in f64 where it gives a double', () => {
    const halves = bothTake(
      file(
        'export function k(xs: array<f64, 2>): f64 {',
        '  const exact = xs.reduce((s, x) => s + x, 0.);',
        '  const single = xs.reduce((t, y) => t + f32(y), 0.);',
        '  return exact - single;',
        '}',
      ),
    );
    expect(halves.hover('s, x')).toContain('s: f64');
    expect(halves.hover('t, y')).toContain('t: f32');
    expect(halves.hover('exact')).toContain('exact: f64');
    expect(halves.hover('single')).toContain('single: f32');
  });

  it('reads its number anew for each copy of a generic function', () => {
    const source = file(
      'function last<T extends f32 | f64>(xs: array<T, 2>): f64 {',
      '  return f64(xs.reduce((_, x) => x, 0.));',
      '}',
      'export function doubles(xs: array<f64, 2>): f64 { return last(xs); }',
      'export function singles(xs: array<f32, 2>): f64 { return last(xs); }',
    );
    const { result } = bothTake(source);
    expect(result.eval('doubles', [[0.1, 0.2]])).toBe(0.2);
    expect(result.eval('singles', [[0.5, 0.25]])).toBe(0.25);
  });

  it('does so over a list whose size the host gives, in the debugger too', () => {
    const source = file(
      'export function k(xs: array<f64>): f64 { return xs.reduce((s, x) => s + x, 0.); }',
    );
    const xs = [1, 2 ** -30, 2 ** -31];
    const sum = 1 + 2 ** -30 + 2 ** -31;
    expect(bothTake(source).result.eval('k', [xs])).toBe(sum);
    expect(steppedResult(source, 'k', [xs])).toBe(sum);
  });
});

describe('a function that fits neither reading', () => {
  const adding = (elem: string): string =>
    file(
      'const SCALE: f64 = 0.1;',
      `export function k(xs: array<${elem}, 3>): f64 {`,
      '  return f64(xs.reduce((s, x) => { s += x > 0.; return s; }, 0.)) * SCALE;',
      '}',
    );

  it('is refused as an f32 over a list of singles, and as an f64 over a list of doubles', () => {
    bothRefuse(
      adding('f32'),
      'TS8003',
      'Type mismatch: cannot += f32 and bool. Types must match, or cast with f32()/i32()/u32().',
    );
    bothRefuse(
      adding('f64'),
      'TS8003',
      'Type mismatch: cannot += f64 and bool. Types must match, or cast with f64()/i32()/u32().',
    );
  });
});
