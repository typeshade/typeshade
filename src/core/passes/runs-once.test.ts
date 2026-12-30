// Verifies: Rule 7.9
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { compileModuleJs } from '../cpu-codegen.js';
import { compileModule, type CpuValue } from '../oracle.js';

const HEAD = `"use typeshade";
declare function h(x: f32): f32;
function through(x: f32): f32 { return h(x); }
`;

describe('a host call in the index of a kernel store runs once', () => {
  it.each([
    ['a store', 'xs[u32(h(0.))] = 5.;', [5, 2], [0]],
    ['a store through a function', 'xs[u32(through(0.))] = 5.;', [5, 2], [0]],
    ['a store with an operator', 'xs[u32(h(0.))] += 5.;', [6, 2], [0]],
    ['an increment', 'xs[u32(h(0.))]++;', [2, 2], [0]],
    ['a store of a host value', 'xs[u32(h(0.))] = h(1.);', [1, 2], [0, 1]],
    ['a store outside the array', 'xs[u32(h(7.))] = 5.;', [1, 2], [7]],
    ['a value for a store outside the array', 'xs[7] += h(9.);', [1, 2], [9]],
  ] as const)('%s', (_, body, stored, calls) => {
    const { result } = bothTake(`${HEAD}export function k(xs: array<f32>): void { ${body} }`, {
      allowedWarnings: ['TS8070', 'Backend emit failed: the module needs host symbols'],
    });
    for (const engine of [compileModule, compileModuleJs]) {
      const seen: number[] = [];
      const xs = [1, 2];
      const h = (x: number): number => {
        seen.push(x);
        return x;
      };
      engine(result.module, { externs: { h } }).fns['k']!(xs);
      expect([xs, seen], engine.name).toEqual([[...stored], [...calls]]);
    }
  });
});

describe('a host call in an inner index of a kernel store', () => {
  it.each([
    ['ps[0][u32(h(1.))] = 5.;', [[1, 5]], [1]],
    ['ps[7][u32(h(1.))] = 5.;', [[1, 2]], [1]],
    ['ps[u32(h(0.))][u32(h(1.))] += 5.;', [[1, 7]], [0, 1]],
  ] as const)('runs once, inside the array and outside it, in %s', (body, stored, calls) => {
    const { result } = bothTake(`${HEAD}export function k(ps: array<vec2>): void { ${body} }`, {
      allowedWarnings: ['TS8070', 'Backend emit failed: the module needs host symbols'],
    });
    for (const engine of [compileModule, compileModuleJs]) {
      const seen: number[] = [];
      const ps = [[1, 2]];
      const h = (x: number): number => {
        seen.push(x);
        return x;
      };
      engine(result.module, { externs: { h } }).fns['k']!(ps as unknown as CpuValue);
      const want: unknown = [stored, calls];
      expect([ps, seen], engine.name).toEqual(want as never);
    }
  });
});
