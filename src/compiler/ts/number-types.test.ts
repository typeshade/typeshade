// Verifies: Rule 4.6, Rule 12.7 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../core/oracle.js';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';

const program = (body: string): string => `"use typeshade"\n${body}\n`;

const functionsOf = (wgsl: string | undefined): string[] =>
  [...(wgsl ?? '').matchAll(/^fn (\w+\([^)]*\) -> \w+)/gm)].map((m) => m[1]!);

describe('boolean written as a type is bool', () => {
  it('is accepted as a local, a parameter and a result, with bool in the emit', () => {
    const h = bothTake(
      program(
        'function pick(b: boolean, x: f32): boolean { return b && x > 0; }\n' +
          'export function f(x: f32): f32 { const c: boolean = pick(x > 1, x); return c ? x : 0; }',
      ),
    );
    expect(h.result.wgsl).toContain('fn pick(b: bool, x: f32) -> bool');
  });
});

describe('number written as a type is inferred from its uses', () => {
  it('a local reads as one with no annotation, so an integer use decides it', () => {
    const h = bothTake(
      program(
        'export function f(xs: array<f32, 4>, v: u32): f32 {\n' +
          '  let n: number = 0; n += v; const m: number = 1;\n  return xs[m] + f32(n);\n}',
      ),
    );
    expect(h.result.wgsl).toContain('var n: u32 = 0u');
  });

  it('a result reads as one with no annotation, so the call decides it', () => {
    const h = bothTake(
      program(
        'function g(): number { return 2; }\nexport function f(v: u32): u32 { return v + g(); }',
      ),
    );
    expect(h.result.wgsl).toContain('fn g() -> u32');
  });

  it('a list, a class field and a uniform read as f32 where no use decides', () => {
    const h = bothTake(
      program(
        'class P { a: number = 0 }\ndeclare const u: uniform<number>;\n' +
          'export function f(x: f32): f32 {\n  const a: number[] = [1, 2];\n  const p = new P();\n' +
          '  p.a = x;\n  return a[0] * x + p.a * u;\n}',
      ),
    );
    expect(h.result.wgsl).toContain('a: f32');
  });
});

describe('a parameter written number or with no annotation takes its width from the calls', () => {
  const scale = 'function scale(v: number, k: number): number { return v * k; }\n';

  it('has the width of the values the calls pass', () => {
    const h = bothTake(program(`${scale}export function f(x: f32): f32 { return scale(x, 2); }`));
    expect(functionsOf(h.result.wgsl)).toContain('scale_f32_f32(v: f32, k: f32) -> f32');
  });

  it('is the same with no annotation, and the editor says nothing of an implicit any', () => {
    const h = bothTake(
      program(
        'function scale(v, k) { return v * k; }\nexport function f(x: f32): f32 { return scale(x, 2); }',
      ),
    );
    expect(functionsOf(h.result.wgsl)).toContain('scale_f32_f32(v: f32, k: f32) -> f32');
  });

  it('is compiled once for each set of widths the calls use, and no call is refused', () => {
    const h = bothTake(
      program(
        `${scale}export function f(x: f32, i: i32): f32 { return scale(x, 2) + f32(scale(i, 2)); }`,
      ),
    );
    expect(functionsOf(h.result.wgsl)).toEqual(
      expect.arrayContaining([
        'scale_f32_f32(v: f32, k: f32) -> f32',
        'scale_i32_i32(v: i32, k: i32) -> i32',
      ]),
    );
  });

  it('is f32 on an exported function, which the host calls', () => {
    const h = bothTake(
      program('export function scale(v: number, k: number): f32 { return v * k; }'),
    );
    expect(h.result.wgsl).toContain('fn scale(v: f32, k: f32) -> f32');
  });

  it('shows the width the compiler gave in the hover of the parameter', () => {
    const h = bothHalves(program(`${scale}export function f(x: f32): f32 { return scale(x, 2); }`));
    expect(h.hover('v: number')).toContain('(parameter) v: f32');
    expect(h.hover('scale(x')).toContain('function scale(v: f32, k: f32): f32');
  });
});

describe('a number that one use makes an integer and that "/" divides stays refused', () => {
  it('is refused in both halves with the remedy', () => {
    bothRefuse(
      program(
        'export function f(v: u32): f32 { const n: number = 3; const a: u32 = n; return f32(n / 2); }',
      ),
      'TS8003',
      '"n" is a u32 where another line reads it, and no operand of "n / 2" has a declared type, so the "/" does not say which division it is. Write "f32(n) / 2" for the float division.',
    );
  });
});

describe('the CPU oracle runs each copy of a parameter inferred from the calls', () => {
  it('gives the value JavaScript gives, on both CPU paths', () => {
    const h = bothTake(
      program(
        'function scale(v, k) { return v * k; }\n' +
          'export function run(): f32 { const i: i32 = 7; return scale(1.5, 2) + f32(scale(i, 2)); }\n' +
          '@fragment export function fs(): vec4 { return vec4(run()); }',
      ),
    );
    for (const make of [compileModule, compileModuleJs]) {
      expect(make(h.result.module).fns.run!(), make.name).toBe(17);
    }
  });
});

describe('a parameter with a default and no annotation is inferred, not refused', () => {
  it('takes f32 from the default where no call passes it, and the width of a call that does', () => {
    const h = bothTake(
      program(
        'function bump(v, k = 2) { return v * k; }\n' +
          'export function f(x: f32, i: i32): f32 { return bump(x) + f32(bump(i, 3)); }',
      ),
    );
    expect(functionsOf(h.result.wgsl)).toEqual(
      expect.arrayContaining([
        'bump_f32_f32(v: f32, k: f32) -> f32',
        'bump_i32_i32(v: i32, k: i32) -> i32',
      ]),
    );
  });

  it('is f32 on an exported function', () => {
    const h = bothTake(program('export function bump(v, k = 2): f32 { return v * k; }'));
    expect(h.result.wgsl).toContain('fn bump(v: f32, k: f32) -> f32');
  });
});
