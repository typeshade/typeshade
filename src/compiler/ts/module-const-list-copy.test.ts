// Verifies: Rule 5.1 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'vitest';
import { bothTake } from '../../testing/both-halves.js';

const copyOf = (type: string, result: string): string =>
  `"use typeshade";
const xs = [1, 2, 3];
const ys: array<${type}, 3> = xs;
export function t(): ${result} { return ys[0]; }
`;

describe('a module const that copies an untyped module list const', () => {
  it('lets its declared u32 element type decide the list, as a local copy does', () => {
    const wgsl = bothTake(copyOf('u32', 'u32')).result.wgsl;
    expect(wgsl).toContain('const xs: array<u32, 3> = array<u32, 3>(1u, 2u, 3u);');
    expect(wgsl).toContain('const ys: array<u32, 3> = xs;');
  });

  it('lets its declared i32 element type decide the list', () => {
    const wgsl = bothTake(copyOf('i32', 'i32')).result.wgsl;
    expect(wgsl).toContain('const xs: array<i32, 3> = array<i32, 3>(1, 2, 3);');
  });

  it('keeps the list f32 for a declared f32 copy', () => {
    const wgsl = bothTake(copyOf('f32', 'f32')).result.wgsl;
    expect(wgsl).toContain('const xs: array<f32, 3> = array<f32, 3>(1.0, 2.0, 3.0);');
  });
});
