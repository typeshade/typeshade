// Verifies: Rule 6.3 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../core/passes/opt/optimize.js';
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
    ['const K = max(i32(2000000000), 1) * 2 / 4;', 'const K: i32 = -73741824;'],
    ['const K: i32 = max(10, i32(7)) % 4;', 'const K: i32 = 2;'],
    ['const K: i32 = countOneBits(i32(7));', 'const K: i32 = 3;'],
    ['const K = firstLeadingBit(i32(-8));', 'const K: i32 = 2;'],
    ['const K = extractBits(i32(-1), u32(4), u32(8));', 'const K: i32 = -1;'],
    ['const K = reverseBits(i32(1));', 'const K: i32 = -2147483648;'],
    ['const K: u32 = max(u32(2654435761), 1);', 'const K: u32 = 2654435761u;'],
    ['const K: f32 = abs(1e10) % 900.;', 'const K: f32 = 100.0;'],
    ['const K: f32 = exp(88.72283907);', 'const K: f32 = 3.4028234663852886e+38;'],
    ['const K: f32 = cos(2.);', 'const K: f32 = -0.416146844625473;'],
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

  it('keeps the expression of a vector', () => {
    const { wgsl } = bothTake(
      module('const V = vec2(sin(1.), 0.);\n', 'export function u(): f32 { return V.x; }'),
    ).result;
    expect(constLines(wgsl!)).toEqual(['const V: vec2<f32> = vec2<f32>(sin(1.0), 0.0);']);
  });

  it('leaves a constant with no value at compile time to the shader', () => {
    const { wgsl } = bothTake(
      module('const K: f32 = sqrt(-1.);\n', 'export function u(): f32 { return K; }'),
    ).result;
    expect(wgsl).toContain('let _k_K = sqrt(');
    expect(constLines(wgsl!)).toEqual([]);
  });
});

describe('a module constant over f32() rounds where TypeScript does (Rule 6.3)', () => {
  it.each([
    ['const A = f32(K) - 16777216;', 0],
    ['const A = Math.fround(K) - 16777216;', 0],
    ['const A: i32 = i32(f32(K) - 16777216);', 0],
    ['const B = f32(K); const A = Math.abs(B) - 16777216;', 0],
    ['const A = Math.fround(16777217) % 3;', 1],
    ['const A = Math.max(f32(16777217.), 1.) - 16777216.;', 0],
    ['const A = i32(f32(16777216) + 1) - 16777212;', 5],
    ['const A = u32(f32(16777216) + 1) - 16777212;', 5],
    ['const A = i32(f32(10) - 0.3 / 16777217.0);', 9],
    ['const A = f32(f32(1) + 16777217) - 16777216;', 2],
    ['const A = f32(f32(100) - 4194307.3);', -4194207.25],
    ['const A = -i32(f32(16777216) + 1) + 16777212;', -5],
    ['const A = K - 16777216;', 1],
    ['const A = 3 / (Math.max(f32(K), 1) - K);', -3],
    ['const A: f32 = f32(16777216) + 1 + 1 - 16777216;', 2],
  ])('%s is %d', (constant, value) => {
    const source = `"use typeshade";
const K = 16777217;
${constant}
export function t(): f32 { return f32(A); }`;
    const { module } = bothTake(source).result;
    const at = (level: OptLevel): unknown =>
      compileModule(optimizeAt(module, level), { precision: 'f32' }).fns['t']!();
    expect([at('O0'), at('O1'), at('O2')]).toEqual([value, value, value]);
  });

  it('gives a constant, an enum member, an array length and a label one number', () => {
    const { result } = bothTake(`"use typeshade";
const T = f32(0.7);
const C = i32(T * 10);
enum M { A = i32(T * 10) }
const N = i32(f32(16777216) + 1) - 16777212;
export function t(x: i32): i32 {
  switch (x) { case C: return M.A; case N - 4: return new Array(N).fill(1.5).length; default: return 0; }
}`);
    expect(result.eval('t', [6])).toBe(6);
    expect(result.eval('t', [1])).toBe(5);
  });
});
