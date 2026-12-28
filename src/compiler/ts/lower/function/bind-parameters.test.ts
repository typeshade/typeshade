// Verifies: Rule 8.8
import { describe, expect, it } from 'bun:test';
import { agrees, glslOf, type Arrays } from '../../../../testing/kernel-agreement.js';

const DATA: Arrays = [
  [1, 2],
  [0, 0],
  6,
] as unknown as Arrays;

const OVER = 'export function f(a: array<f32>, out: array<f32>, y: f32): void {';

describe('a kernel function that writes its own number parameter writes its own copy', () => {
  it.each([
    ['before a loop', `y += 1.;\n  a.forEach((v: f32, i: i32) => { out[i] = v + y; });`],
    ['with an increment', `y++;\n  for (let i = 0; i < a.length; i++) { out[i] = a[i] + y; }`],
    [
      'beside a callback parameter of the same name',
      `y += 1.;\n  a.forEach((y: f32, i: i32) => { y *= 2.; out[i] = y; });\n  out[1] += y;`,
    ],
  ])('%s', (_, body) => {
    const m = agrees(`${OVER}\n  ${body}\n}`, DATA);
    expect(glslOf(m)).toContain('uniform float y;');
  });
});
