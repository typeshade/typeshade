// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { F32_MAX } from '../../core/f32-max.js';
import { emitModuleAt } from '../../core/backends/wgsl.js';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { foldFloatLit } from './lit-fold-float.js';

describe('foldFloatLit', () => {
  it('folds an operation whose value fits the f32 range', () => {
    expect(foldFloatLit('+', 1, 2)).toBe(3);
    expect(foldFloatLit('*', 3e38, 1)).toBe(3e38);
    expect(foldFloatLit('/', 1, 4)).toBe(0.25);
  });

  it('keeps the operation of a value past the f32 range', () => {
    expect(foldFloatLit('*', 3e38, 10)).toBeUndefined();
    expect(foldFloatLit('+', 3e38, 3e38)).toBeUndefined();
    expect(foldFloatLit('-', -3e38, 3e38)).toBeUndefined();
  });

  it('keeps the division by zero', () => {
    expect(foldFloatLit('/', 1, 0)).toBeUndefined();
  });

  it('keeps the operation of an infinite value', () => {
    expect(foldFloatLit('/', 1e38, 1e-300)).toBeUndefined();
    expect(foldFloatLit('*', 1e308, 10)).toBeUndefined();
  });
});

const HEADER = `"use typeshade";
declare const o: storage<array<f32>, "read_write">;
`;

const kernel = (body: string, module = ''): string => `${HEADER}${module}
@compute([1, 1, 1]) export function k() {
  ${body}
}
`;

const shade = (body: string): string => `"use typeshade"
@fragment export function fs(uv: location<0, vec2>): vec4 {
  ${body}
}
`;

const LEVELS = ['O0', 'O1', 'O2'] as const;

const literalsPastF32 = (text: string): string[] =>
  (text.match(/\d+(\.\d+)?e\+\d+/g) ?? []).filter((t) => Number(t) > F32_MAX);

function runTimeAtEachLevel(source: string): void {
  const { result } = bothTake(source);
  for (const level of LEVELS) {
    const wgsl = emitModuleAt(result.module, level);
    expect(wgsl, level).toContain('df64_');
    expect(literalsPastF32(wgsl), level).toEqual([]);
  }
  expect(literalsPastF32(result.wgsl ?? '')).toEqual([]);
}

describe('an f64 constant operation past the f32 range (Rule 11.27)', () => {
  const COMPUTE: [string, string, string?][] = [
    ['a product read as an f32', 'o[0] = f32(f64(1e38) * 4.);'],
    ['a module constant as an operand', 'o[0] = f32(f64(K) * 4.);', 'const K = 1e38'],
    ['a sum', 'o[0] = f32(f64(3e38) + f64(3e38));'],
    ['a difference', 'o[0] = f32(f64(-3e38) - f64(3e38));'],
    ['a quotient', 'o[0] = f32(f64(1e38) / 1e-10);'],
    ['a product just past the range', `o[0] = f32(f64(${F32_MAX}) * 1.00000001);`],
    ['an infinite quotient', 'o[0] = f32(f64(1e38) / 1e-300);'],
    ['a widening of a narrowing', 'o[0] = f32(f64(f32(f64(1e38) * 4.)));'],
    ['a function-level const', 'const y = f64(1e38) * 4.\n  o[0] = f32(y);'],
    ['a module f32 constant', 'o[0] = M;', 'const M: f32 = f32(f64(1e38) * 4.)'],
    ['a module f32 variable', 'o[0] = M;', 'let M: f32 = f32(f64(1e38) * 4.)'],
    ['a module f64 variable', 'o[0] = f32(M);', 'let M: f64 = f64(1e38) * 4.'],
    ['a module f32 constant of a root', 'o[0] = M;', 'const M: f32 = f32(sqrt(f64(2.)))'],
  ];
  for (const [name, body, module] of COMPUTE) {
    it(`${name}: both halves take it and it is computed at run time`, () => {
      runTimeAtEachLevel(kernel(body, module));
    });
  }

  const RENDER: [string, string][] = [
    ['a comparison', 'return vec4(f32(f64(1e38) * 4. > f64(uv.x)), 0., 0., 1.)'],
    ['a run-time sum', 'return vec4(f32(f64(uv.x) + f64(1e38) * 4.), 0., 0., 1.)'],
    ['a run-time difference', 'return vec4(f32(f64(1e38) * f64(4.) - f64(uv.x)), 0., 0., 1.)'],
    [
      'a selection',
      'const c = uv.x > 0.5\n  return vec4(f32(select(f64(1e38) * 4., f64(1.), c)), 0., 0., 1.)',
    ],
  ];
  for (const [name, body] of RENDER) {
    it(`${name}: both halves take it on WGSL and GLSL`, () => {
      const source = shade(body);
      runTimeAtEachLevel(source);
      const { result } = bothTake(source);
      const glsl = result.glsl?.fragment ?? '';
      expect(glsl).toContain('df64_');
      expect(literalsPastF32(glsl)).toEqual([]);
    });
  }

  it('sets a module f64 variable at the start of the entry, with the guard', () => {
    const { result } = bothTake(kernel('o[0] = f32(M);', 'let M: f64 = f64(2.) * 3.'));
    for (const level of LEVELS) {
      expect(emitModuleAt(result.module, level), level).toMatch(
        /var<private> M: vec2<f32>;[^]*M = df64_mul\(.*, _fp64_g\);/,
      );
    }
  });

  it('folds a product inside the f32 range', () => {
    for (const [body, literal] of [
      ['o[0] = f32(f64(1e37) * 4.);', '4e+37'],
      ['o[0] = f32(f64(1.5) * 4.);', '6.0'],
    ] as const) {
      const { result } = bothTake(kernel(body));
      for (const level of LEVELS) {
        const wgsl = emitModuleAt(result.module, level);
        expect(wgsl, level).toContain(`o[0] = ${literal};`);
        expect(wgsl, level).not.toContain('df64_');
      }
    }
  });

  it('keeps the refusal of an f64 module constant past the range (Rule 6.3)', () => {
    bothRefuse(
      kernel('o[0] = f32(M);', 'const M: f64 = f64(1e38) * 4.'),
      'TS8003',
      'Module const "M" is f64, but its value cannot be represented by two finite f32 words. ' +
        "Use a finite value within the emulated double's f32 range.",
    );
  });

  it('keeps the refusal of an f64 override', () => {
    bothRefuse(
      kernel('o[0] = f32(Q);', 'declare const Q: override<f64>'),
      'TS8014',
      'override "Q" must be f32, i32, u32 or bool, not f64.',
    );
  });

  it('widens an f32 override and computes at run time', () => {
    runTimeAtEachLevel(kernel('o[0] = f32(f64(Q) * 4.);', 'const Q: override<f32> = 1e38'));
  });
});
