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

const pointer = (wgsl: string | undefined): string =>
  `WGSL takes it as a pointer${wgsl === undefined ? '' : `, \`ptr<function, ${wgsl}>\``} for a local;`;

describe('the reference line of a parameter that its function writes', () => {
  it.each([
    ['array<f32>', 'array<f32>'],
    ['array<f64>', undefined],
    ['array<vec3>', 'array<vec3<f32>>'],
    ['array<vec3f64>', undefined],
    ['array<mat2x2>', 'array<mat2x2<f32>>'],
    ['array<mat2x2<f64>>', undefined],
  ])('names the WGSL type of a kernel parameter %s only where WGSL has it', (type, wgsl) => {
    const hover = bothTake(kernel(type)).hover('p[i] =');
    expect(hover).toContain(`(parameter) p: ${type}`);
    expect(hover).toContain(pointer(wgsl));
  });

  it.each([
    ['array<f32, 4>', 'array<f32, 4>'],
    ['array<f64, 4>', undefined],
    ['array<array<f64, 2>, 2>', undefined],
    ['[f32, f32]', 'array<f32, 2>'],
    ['[f64, f64]', undefined],
  ])('names the WGSL type of a parameter %s only where WGSL has it', (type, wgsl) => {
    expect(bothTake(written(type)).hover('p[0]')).toContain(pointer(wgsl));
  });
});
