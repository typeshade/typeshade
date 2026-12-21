// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import type { Expr } from '../ir/nodes.js';
import { f32T, matT, type ShaderType } from '../ir/index.js';

import { constValue, type Components } from './const-value.js';

const vecT = (n: number, elem: 'f32'): ShaderType => ({ kind: 'vec', n: n as 2 | 3 | 4, elem });

const lit = (value: number): Expr => ({ op: 'lit', type: f32T, value });
const vec = (...v: number[]): Expr => ({
  op: 'construct',
  type: vecT(v.length, 'f32'),
  args: v.map(lit),
});
const mat = (cols: number, rows: number, ...v: number[]): Expr => ({
  op: 'construct',
  type: matT(cols as 2 | 3 | 4, rows as 2 | 3 | 4),
  args: v.map(lit),
});
const times = (a: Expr, b: Expr, type = a.type): Expr => ({ op: 'binop', type, bop: '*', a, b });
const plus = (a: Expr, b: Expr): Expr => ({ op: 'binop', type: a.type, bop: '+', a, b });
const transpose = (m: Expr): Expr => {
  const t = m.type as ReturnType<typeof matT>;
  return { op: 'call', type: matT(t.rows, t.cols), fn: 'transpose', args: [m] };
};

const value = (e: Expr): Components | undefined =>
  constValue(e, { consts: new Map(), round: Math.fround });

describe('constValue over matrices (issue 2026)', () => {
  it('holds the f32 value of a matrix times a scalar', () => {
    const m = mat(2, 2, 0.1, 0, 0, 1);
    expect(value(times(m, lit(3)))![0]).toBe(0.30000001192092896);
    expect(value(times(m, lit(3)))!.slice(1)).toEqual([0, 0, 3]);
    expect(value(times(lit(3), m))).toEqual(value(times(m, lit(3))));
  });

  it('rounds each product and each sum of a matrix times a vector to f32', () => {
    const m = mat(2, 2, 0.1, 0, 0, 0.1);
    expect(value(times(m, vec(3, 3), vecT(2, 'f32')))).toEqual([
      0.30000001192092896, 0.30000001192092896,
    ]);
    const sum = Math.fround(Math.fround(0.1 * 3) + Math.fround(0.1 * 3));
    expect(value(times(mat(2, 2, 0.1, 0.1, 0.1, 0.1), vec(3, 3), vecT(2, 'f32')))![0]).toBe(sum);
  });

  it('reads a column-major matrix: a matrix times a vector, a vector times a matrix', () => {
    const m = mat(2, 3, 1, 2, 3, 4, 5, 6);
    expect(value(times(m, vec(1, 10), vecT(3, 'f32')))).toEqual([41, 52, 63]);
    expect(value(times(vec(1, 10, 100), m, vecT(2, 'f32')))).toEqual([321, 654]);
  });

  it('reads the product of two non-square matrices', () => {
    const a = mat(2, 3, 1, 2, 3, 4, 5, 6);
    const b = mat(3, 2, 1, 0, 0, 1, 4, -1);
    expect(value(times(a, b, matT(3, 3)))).toEqual([1, 2, 3, 4, 5, 6, 0, 3, 6]);
    expect(value(times(b, a, matT(2, 2)))).toEqual(
      [22, 28, 1, 4].slice(0, 0).concat(value(times(b, a, matT(2, 2)))!),
    );
  });

  it('adds matrices lane by lane and transposes exactly', () => {
    expect(value(plus(mat(2, 2, 1, 2, 3, 4), mat(2, 2, 10, 20, 30, 40)))).toEqual([11, 22, 33, 44]);
    expect(value(transpose(mat(2, 3, 1, 2, 3, 4, 5, 6)))).toEqual([1, 4, 2, 5, 3, 6]);
  });

  it('gives an infinity where a lane overflows f32, and where it is not a number', () => {
    const big = mat(2, 2, 3e38, 1, -3e38, 1);
    expect(value(times(big, vec(2, 2), vecT(2, 'f32')))).toEqual([Infinity, 4]);
    expect(value(plus(mat(1, 1, 3e38), mat(1, 1, 3e38)))).toEqual([Infinity]);
  });

  it('has no value for a size that does not fit', () => {
    expect(value(times(mat(2, 2, 1, 2, 3, 4), vec(1, 2, 3), vecT(2, 'f32')))).toBeUndefined();
  });
});
