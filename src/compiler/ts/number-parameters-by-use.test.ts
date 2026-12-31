// Verifies: Rule 4.6 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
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
    expect(h.result.wgsl).toContain('@location(0) @interpolate(flat) n: i32');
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
      const xs = [0, 0, 0, 0];
      make(h.result.module).fns.k!(xs, 2);
      expect(xs, make.name).toEqual([0, 0, 1, 0]);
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

describe('an integer-written literal argument takes its width from the uses in the body', () => {
  it('reads an index as i32 and runs on both CPU paths', () => {
    const h = bothTake(
      program(
        'function at(xs: array<f32, 4>, i: number): f32 { return xs[i]; }\n' +
          'export function f(xs: array<f32, 4>): f32 { return at(xs, 2); }',
      ),
    );
    expect(h.result.wgsl).toContain('fn at_i32(xs: array<f32, 4>, i: i32) -> f32');
    for (const make of [compileModule, compileModuleJs]) {
      expect(make(h.result.module).fns.f!([1, 2, 3, 4]), make.name).toBe(3);
    }
  });

  it('reads a comparison with a u32 as u32', () => {
    const h = bothTake(
      program(
        'function below(i: number, n: u32): bool { return i < n; }\n' +
          'export function f(n: u32): bool { return below(3, n); }',
      ),
    );
    expect(h.result.wgsl).toContain('fn below_u32(i: u32, n: u32) -> bool');
    for (const make of [compileModule, compileModuleJs]) {
      const fns = make(h.result.module).fns;
      expect(fns.f!(5), make.name).toBe(true);
      expect(fns.f!(2), make.name).toBe(false);
    }
  });

  it('keeps the demands of two copies of one function apart', () => {
    const h = bothTake(
      program(
        'function pick(xs: array<f32, 4>, i: number, a: number, b: number): f32 {\n' +
          '  return xs[i] + f32(a) + f32(b);\n}\n' +
          'export function f(xs: array<f32, 4>, p: i32, q: u32): f32 {\n' +
          '  return pick(xs, 1, p, q) + pick(xs, 2, q, p);\n}',
      ),
    );
    expect(h.result.wgsl).toContain('fn pick_i32_i32_u32(');
    expect(h.result.wgsl).toContain('fn pick_i32_u32_i32(');
    for (const make of [compileModule, compileModuleJs]) {
      expect(make(h.result.module).fns.f!([1, 2, 3, 4], 1, 2), make.name).toBe(
        2 + 1 + 2 + 3 + 2 + 1,
      );
    }
  });
});

describe('a method and a local function get a copy for each width their calls use', () => {
  it('compiles a method for an i32 call and an f32 call, and runs both on the CPU paths', () => {
    const h = bothTake(
      program(
        'class K {\n  scale(v: number, k: number): number { return v * k; }\n}\n' +
          'export function f(i: i32): i32 { const k = new K(); return k.scale(i, 2); }\n' +
          'export function g(x: f32): f32 { const k = new K(); return k.scale(x, 2); }',
      ),
    );
    expect(h.result.wgsl).toContain(
      'K_scale_i32_i32(self_: ptr<function, K>, v: i32, k: i32) -> i32',
    );
    expect(h.result.wgsl).toContain(
      'K_scale_f32_f32(self_: ptr<function, K>, v: f32, k: f32) -> f32',
    );
    for (const make of [compileModule, compileModuleJs]) {
      const fns = make(h.result.module).fns;
      expect(fns.f!(21), make.name).toBe(42);
      expect(fns.g!(1.5), make.name).toBe(3);
    }
  });

  it('compiles a static function for a u32 call', () => {
    const h = bothTake(
      program(
        'class K {\n  static inc(a: number): number { return a + 1; }\n}\n' +
          'export function f(i: u32): u32 { return K.inc(i); }',
      ),
    );
    expect(h.result.wgsl).toMatch(/fn K_inc_u32\(a: u32\) -> u32/);
    for (const make of [compileModule, compileModuleJs]) {
      expect(make(h.result.module).fns.f!(4), make.name).toBe(5);
    }
  });

  it('reads a literal method argument from the index in the body', () => {
    const h = bothTake(
      program(
        'class K {\n  at(xs: array<f32, 4>, i: number): f32 { return xs[i]; }\n}\n' +
          'export function f(xs: array<f32, 4>): f32 { const k = new K(); return k.at(xs, 2); }',
      ),
    );
    expect(h.result.wgsl).toContain('i: i32');
    for (const make of [compileModule, compileModuleJs]) {
      expect(make(h.result.module).fns.f!([1, 2, 3, 4]), make.name).toBe(3);
    }
  });

  it('compiles a local function for a u32 call and an f32 call', () => {
    const h = bothTake(
      program(
        'export function f(i: u32): u32 {\n  function inc(a: number): number { return a + 1; }\n  return inc(i);\n}\n' +
          'export function g(x: f32): f32 {\n  function inc(a: number): number { return a + 1; }\n  return inc(x);\n}',
      ),
    );
    expect(h.result.wgsl).toContain('(a: u32) -> u32');
    expect(h.result.wgsl).toContain('(a: f32) -> f32');
    for (const make of [compileModule, compileModuleJs]) {
      const fns = make(h.result.module).fns;
      expect(fns.f!(4), make.name).toBe(5);
      expect(fns.g!(1.5), make.name).toBe(2.5);
    }
  });

  it('reads a literal local-function argument from the index in the body', () => {
    const h = bothTake(
      program(
        'export function f(xs: array<f32, 4>): f32 {\n  function at(i: number): f32 { return xs[i]; }\n  return at(2);\n}',
      ),
    );
    expect(h.result.wgsl).toContain('i: i32');
    for (const make of [compileModule, compileModuleJs]) {
      expect(make(h.result.module).fns.f!([1, 2, 3, 4]), make.name).toBe(3);
    }
  });
});
