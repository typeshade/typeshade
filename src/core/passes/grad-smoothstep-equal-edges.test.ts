// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { compileModule } from '../oracle.js';
import { grad } from './grad.js';

const module = compile(`"use typeshade";
export function band(lo: f32, hi: f32, x: f32): f32 { return smoothstep(lo, hi, x); }
export function at(x: f32): f32 { return band(1., 1., x); }
export function between(x: f32): f32 { return band(0., 1., x); }
export function lanes(lo: vec2, hi: vec2, x: vec2): vec2 { return smoothstep(lo, hi, x); }
`).module;

const derivative = (fn: string, wrt = 'x'): ((...a: number[]) => number) => {
  const d = grad(module, fn, wrt);
  return compileModule(d.module).fns[d.name] as (...a: number[]) => number;
};

describe('grad of smoothstep at equal edges is 0 (Rule 11.27)', () => {
  it('is 0 below, at and above the edge for constant equal edges', () => {
    const d = derivative('at');
    expect([d(0.5), d(1), d(1.5)]).toEqual([0, 0, 0]);
  });

  it('is 0 below, at and above the edge for run-time equal edges', () => {
    const d = derivative('band');
    expect([d(1, 1, 0.5), d(1, 1, 1), d(1, 1, 1.5)]).toEqual([0, 0, 0]);
  });

  it('keeps the derivative of edges in order', () => {
    expect(derivative('between')(0.5)).toBe(1.5);
    expect(derivative('band')(0, 1, 0.5)).toBe(1.5);
  });
});
