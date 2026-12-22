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

const LINE =
  "The caller's object: this function writes it. Assigning to a field or an element of `p` " +
  'changes the object the caller passed.';

describe('the reference line of a parameter that its function writes', () => {
  it.each([
    'array<f32>',
    'array<f64>',
    'array<vec3>',
    'array<vec3f64>',
    'array<mat2x2>',
    'array<mat2x2<f64>>',
  ])('stands in the hover of a kernel parameter %s', (type) => {
    const hover = bothTake(kernel(type)).hover('p[i] =');
    expect(hover).toContain(`(parameter) p: ${type}`);
    expect(hover).toContain(LINE);
  });

  it.each([
    'array<f32, 4>',
    'array<f64, 4>',
    'array<array<f64, 2>, 2>',
    '[f32, f32]',
    '[f64, f64]',
    'array<f64 | undefined, 2>',
  ])('stands in the hover of a parameter %s', (type) => {
    expect(bothTake(written(type)).hover('p[0]')).toContain(LINE);
  });

  it('names no form of a target, which differs with the call', () => {
    const hover = bothTake(written('array<f32, 4>')).hover('p[0]');
    expect(hover).not.toMatch(/WGSL|GLSL|ptr<|inout/);
  });
});
