import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';

const written = (type: string): string => `"use typeshade";
export function w(p: ${type}): void { p[0] = p[1]; }
`;

const kernel = (type: string): string => `"use typeshade";
export function k(p: ${type}): void {
  for (let i: u32 = 0; i < p.length; i++) {
    p[i] = p[i];
  }
}
`;

const POINTER = 'WGSL takes it as a pointer; GLSL ES 3.00 as an `inout` parameter.';
const BUFFER = 'WGSL takes it as a storage buffer.';

describe('the reference line of a parameter that its function writes', () => {
  it.each([
    'array<f32>',
    'array<f64>',
    'array<vec3>',
    'array<vec3f64>',
    'array<mat2x2>',
    'array<mat2x2<f64>>',
  ])('says that a kernel parameter %s is a storage buffer', (type) => {
    const hover = bothTake(kernel(type)).hover('p[i] =');
    expect(hover).toContain(`(parameter) p: ${type}`);
    expect(hover).toContain(BUFFER);
    expect(hover).not.toContain('pointer');
  });

  it.each([
    'array<f32, 4>',
    'array<f64, 4>',
    'array<array<f64, 2>, 2>',
    '[f32, f32]',
    '[f64, f64]',
    'array<f64 | undefined, 2>',
  ])('says that a parameter %s is a pointer and an inout parameter', (type) => {
    const hover = bothTake(written(type)).hover('p[0]');
    expect(hover).toContain(POINTER);
    expect(hover).not.toContain('storage buffer');
  });
});
