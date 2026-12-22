// Verifies: Rule 6.3 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../core/oracle.js';
import { bothTake } from '../../testing/both-halves.js';

const F = 'const F: f32 = 0.13;\n';
const module = (consts: string, rest: string): string => `"use typeshade";\n${consts}${rest}\n`;
const constLines = (text: string): string[] => text.match(/^const .*;$/gm) ?? [];

describe('a scalar module constant has one value in the program (#2787)', () => {
  it('gives a case label and the declaration the same value on every target', () => {
    const { result, hover } = bothTake(
      module(
        `${F}const K = i32(F * 900.0);\n`,
        `function t(x: i32): i32 { switch (x) { case K: return 1; default: return 0; } }
export function u(): i32 { return t(K); }`,
      ),
    );
    expect(hover('K = i32')).toContain('K: i32');
    expect(result.wgsl).toContain('const K: i32 = 117;');
    expect(result.wgsl).toContain('case 117:');
    expect(result.glsl!.library).toContain('const int K = 117;');
    expect(result.eval('u')).toBe(1);
    expect(compileModule(result.module, { precision: 'f32' }).fns.u!()).toBe(1);
  });

  it.each([
    ['const K = u32(F * 900.0);', 'const K: u32 = 117u;'],
    ['const K = i32(round(F * 900.0));', 'const K: i32 = 117;'],
    ['const K: i32 = max(i32(F * 900.0), 3);', 'const K: i32 = 117;'],
    ['const K = i32(mix(1., 2., 0.5) * 78.);', 'const K: i32 = 117;'],
    ['const K = i32(F);', 'const K: i32 = 0;'],
    ['const K: f32 = abs(F) * 900.0;', 'const K: f32 = 117.0;'],
    ['const K: f32 = trunc(0.1 - F);', 'const K: f32 = -0.0;'],
    ['const K: f32 = cos(2.);', 'const K: f32 = -0.4161468365471424;'],
  ])('%s', (written, emitted) => {
    const { wgsl } = bothTake(
      module(`${F}${written}\n`, 'export function u(): f32 { return f32(K) + F; }'),
    ).result;
    expect(constLines(wgsl!)).toEqual(['const F: f32 = 0.13;', emitted]);
  });

  it('gives a constant over it, a loop bound and a static field that value', () => {
    const { result } = bothTake(
      module(
        `${F}class C { static K = i32(F * 900.0); }\nconst M = C.K + 1;\n`,
        'export function u(): i32 { let n = 0; for (let i = 0; i < M; i++) { n += 1; } return n; }',
      ),
    );
    expect(constLines(result.wgsl!)).toEqual([
      'const F: f32 = 0.13;',
      'const C_K: i32 = 117;',
      'const M: i32 = 118;',
    ]);
    expect(result.eval('u')).toBe(118);
  });

  it('keeps an expression that every target computes to that value', () => {
    const { wgsl } = bothTake(
      module(
        `const A: i32 = max(i32(4), 8);
const B: f32 = floor(2.5);
const D: f32 = sqrt(4.);
const V = vec2(sin(1.), 0.);
`,
        'export function u(): f32 { return f32(A) + B + D + V.x; }',
      ),
    ).result;
    expect(constLines(wgsl!)).toEqual([
      'const A: i32 = max(4, 8);',
      'const B: f32 = floor(2.5);',
      'const D: f32 = sqrt(4.0);',
      'const V: vec2<f32> = vec2<f32>(sin(1.0), 0.0);',
    ]);
  });

  it('leaves a constant with no value at compile time to the shader', () => {
    const { wgsl } = bothTake(
      module('const K: f32 = sqrt(-1.);\n', 'export function u(): f32 { return K; }'),
    ).result;
    expect(wgsl).toContain('let _k_K = sqrt(');
    expect(constLines(wgsl!)).toEqual([]);
  });
});
