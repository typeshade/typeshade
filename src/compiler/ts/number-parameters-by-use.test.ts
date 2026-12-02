// Verifies: Rule 4.6 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'vitest';
import { compileModule } from '../../core/oracle.js';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { bothTake } from '../../testing/both-halves.js';

const program = (body: string): string => `"use typeshade"\n${body}\n`;

describe('an entry parameter is inferred from the uses in its body', () => {
  it('reads an integer from an index, so the input is an i32', () => {
    const h = bothTake(
      program(
        '@fragment export function fs(n: location<0, number>): vec4 {\n' +
          '  const xs = [1, 2, 3, 4];\n  return vec4(f32(xs[n]));\n}',
      ),
    );
    expect(h.result.wgsl).toContain('@location(0) n: i32');
  });

  it('stays f32 where no use decides', () => {
    const h = bothTake(
      program(
        '@fragment export function fs(n: location<0, number>): vec4 { return vec4(n * 0.5); }',
      ),
    );
    expect(h.result.wgsl).toContain('@location(0) n: f32');
  });
});

describe('a kernel function parameter is inferred from the uses in its body', () => {
  it('reads an integer from an index, and the oracle runs it', () => {
    const h = bothTake(
      program('export function k(xs: array<f32>, n: number): void { xs[n] = 1.0; }'),
    );
    for (const make of [compileModule, compileModuleJs]) {
      const xs = new Float32Array(4);
      make(h.result.module).fns.k!(xs, 2);
      expect([...xs], make.name).toEqual([0, 0, 1, 0]);
    }
  });
});

describe('an exported function keeps its plain name and gets a copy for each width its calls use', () => {
  const scale = 'export function scale(v: number, k: number): number { return v * k; }\n';

  it('compiles a copy for an i32 call and runs it on both CPU paths', () => {
    const h = bothTake(
      program(
        `${scale}export function f(i: i32): i32 { return scale(i, 2); }\n` +
          'export function g(x: f32): f32 { return scale(x, 2); }',
      ),
    );
    expect(h.result.wgsl).toContain('fn scale(v: f32, k: f32) -> f32');
    expect(h.result.wgsl).toContain('fn scale_i32_i32(v: i32, k: i32) -> i32');
    for (const make of [compileModule, compileModuleJs]) {
      const fns = make(h.result.module).fns;
      expect(fns.f!(21), make.name).toBe(42);
      expect(fns.g!(1.5), make.name).toBe(3);
      expect(fns.scale!(1.5, 2), make.name).toBe(3);
    }
  });
});
