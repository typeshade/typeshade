// Verifies: Rule 3.2.

import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { hostFace } from './host-face.js';

const SHAPES: Readonly<Record<string, (n: string) => string>> = {
  'a repeated expression': (n) =>
    `for (let i = 0; i < out.length; i++) { out[i] = (a[i] * a[i] + ${n}) * 0.5 + (a[i] * a[i] + ${n}) * ${n}; }`,
  'a loop-invariant product': (n) =>
    `for (let i = 0; i < out.length; i++) { out[i] = a[i] + a[0] * a[1] * ${n} + a[0] * a[1]; }`,
  'an inner loop that unrolls': (n) =>
    `for (let i = 0; i < out.length; i++) { let s = 0.; for (let j: u32 = 0; j < 3; j++) { let t = a[(i + j) % a.length] * ${n}; s += t * t; } out[i] = s; }`,
  'the same expression in two arms': (n) =>
    `for (let i = 0; i < out.length; i++) { let r = 0.; if (a[i] > 1.) { r = (a[i] + ${n}) * (a[i] + ${n}); } else { r = (a[i] - ${n}) * 2.; } out[i] = r + (a[i] + ${n}); }`,
};
const NAMES = ['_lc0', '_cse0', '_licm0', '_gv0', '_u0_t'];

function loopsOf(source: string): string[] {
  const program = `"use typeshade";\n${source}`;
  bothTake(program);
  const face = hostFace(program, {
    fileName: '/app/kernel.shade.ts',
    runtime: '/app/runtime.ts',
  });
  expect(face.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const kernel = face.exports?.find((e) => e.kind === 'kernel');
  if (kernel?.kind !== 'kernel') throw new Error(`k is ${kernel?.kind}`);
  const loops = kernel.face.gl?.loops ?? [];
  expect(loops.length).toBeGreaterThan(0);
  return loops.map((l) => l.glsl as string);
}

function localNames(glsl: string): string[] {
  return [...glsl.matchAll(/^\s+(?:float|int|uint|bool|vec\d|ivec\d|uvec\d) (\w+) =/gmu)].map(
    (m) => m[1]!,
  );
}

describe('a WebGL2 kernel temporary never takes the name of a scalar parameter (Rule 3.2)', () => {
  for (const [shape, body] of Object.entries(SHAPES)) {
    it(`${shape}: a scalar parameter is the host uniform, and no local takes its name`, () => {
      const plain = loopsOf(
        `export function k(a: f32[], out: f32[], qq: f32): void { ${body('qq')} }`,
      );
      expect(plain.flatMap(localNames).some((name) => /^_[a-z]+\d/u.test(name))).toBe(true);
      for (const name of NAMES) {
        for (const glsl of loopsOf(
          `export function k(a: f32[], out: f32[], ${name}: f32): void { ${body(name)} }`,
        )) {
          expect(glsl, name).toContain(`uniform float ${name};`);
          expect(localNames(glsl), name).not.toContain(name);
        }
      }
    });
  }
});
