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
      program('@fragment export function fs(n: location<0, number>): vec4 { return vec4(n * 0.5); }'),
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
