import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { compileModuleJs } from '../cpu-codegen.js';

const SOURCE = `"use typeshade";
export function k(m: mat2, n: mat2): mat2 { let r = m; r *= n; return r; }
`;

describe('a matrix compound product', () => {
  it('is the matrix product on the CPU oracle, as on the GPU', () => {
    const { module } = bothTake(SOURCE).result;
    const product = compileModuleJs(module).fns.k!([1, 2, 3, 4], [5, 6, 7, 8]);
    expect(product).toEqual([23, 34, 31, 46]);
  });
});
