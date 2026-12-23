import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { steppedResult } from '../../testing/stepped-run.js';
import { compileModuleJs } from '../cpu-codegen.js';
import { compileModule } from '../oracle.js';

const sourceOf = (t: string): string => `"use typeshade";
export function k(m: mat2<${t}>, n: mat2<${t}>): mat2<${t}> { let r = m; r *= n; return r; }
`;
const M = [1, 2, 3, 4];
const N = [5, 6, 7, 8];

describe('a matrix compound product', () => {
  it.each(['f32', 'f64'])('is the matrix product in every CPU engine, for %s', (t) => {
    const source = sourceOf(t);
    const { module } = bothTake(source).result;
    const product = [23, 34, 31, 46];
    expect(compileModule(module).fns.k!(M, N)).toEqual(product);
    expect(compileModuleJs(module).fns.k!(M, N)).toEqual(product);
    expect(steppedResult(source, 'k', [M, N])).toEqual(product);
  });
});
