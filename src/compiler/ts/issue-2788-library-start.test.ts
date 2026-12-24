// Verifies: Rule 6.5 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { emitGlslFragment } from '../../core/backends/glsl.js';
import { emitFragment, emitModule } from '../../core/backends/wgsl.js';
import { compileModule } from '../../core/oracle.js';
import { settleConstExprs } from '../../core/passes/const-expr.js';
import type { EntryOwner } from '../../core/passes/const-lift.js';
import { obfuscate } from '../../emit-prod.js';
import { bothTake } from '../../testing/both-halves.js';

const DECLARED = `"use typeshade";
const C = 1. / 0.;
let K: f32 = C;
`;
const LIBRARY = `${DECLARED}export function h(): f32 { return K; }
`;
const ENTRY = `@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(K, uv.x, 0., 1.); }
`;

const START_WGSL = `fn _k_start_K() {
  let _c2 = 1.0;
  let _k_C = (_c2 / 0.0);
  if ((_k_started_K == false)) {
    _k_started_K = true;
    K = _k_C;
  }
}

fn h() -> f32 {
  _k_start_K();
  return K;
}`;
const START_GLSL = `void _k_start_K() {
  float _c2 = 1.0;
  float _k_C = (_c2 / 0.0);
  if ((_k_started_K == false)) {
    _k_started_K = true;
    K = _k_C;
  }
}

float h() {
  _k_start_K();
  return K;
}`;

const loweredValue = (source: string, name: string, entries: EntryOwner): unknown => {
  const { result } = bothTake(source);
  const lowered = settleConstExprs(result.module, entries);
  return compileModule(lowered, { gpuStubs: true }).fns[name]!();
};

describe('a module variable that starts from a moved constant, in a text with no entry (#2788)', () => {
  it('starts in the function that names it, on both targets', () => {
    const { result, hover } = bothTake(LIBRARY);
    expect(result.eval('h')).toBe(Infinity);
    expect(hover('K: f32')).toContain('K: f32');
    expect(result.wgsl).toContain('var<private> _k_started_K: bool = false;');
    expect(result.wgsl).toContain(START_WGSL);
    expect(result.glsl!.library).toContain('bool _k_started_K = false;');
    expect(result.glsl!.library).toContain(START_GLSL);
  });

  it('starts in the function when the fragment leaves the entry to the host', () => {
    const { module } = bothTake(LIBRARY + ENTRY).result;
    const wgsl = emitFragment(module);
    const glsl = emitGlslFragment(module);
    expect(wgsl.source).toContain(START_WGSL);
    expect(glsl.source).toContain(START_GLSL);
    expect(wgsl.declares.functions).toEqual(['_k_start_K', 'h']);
    expect(glsl.declares.functions).toEqual(['_k_start_K', 'h']);
  });

  it('starts at the entry when the module has one', () => {
    const { result } = bothTake(LIBRARY + ENTRY);
    expect(result.wgsl).toContain('  K = _k_C;\n  return vec4<f32>(K, uv.x, 0.0, 1.0);');
    expect(result.wgsl).not.toContain('_k_start');
    expect(result.glsl!.fragment).not.toContain('_k_start');
  });

  it('starts once, so a write in one function reaches the next', () => {
    const source = `"use typeshade";
const C = 1. / 0.;
let K: f32 = 1. / C;
let J: f32 = 5. + 1. / C;
function inc(): void { K += 1.; }
export function h(): f32 { inc(); inc(); return K + J; }
`;
    expect(bothTake(source).result.eval('h')).toBe(7);
    expect(loweredValue(source, 'h', 'module')).toBe(7);
    expect(loweredValue(source + ENTRY, 'h', 'host')).toBe(7);
  });

  it('starts in the function when the fragment keeps its entries, since a host can add its own', () => {
    const { module } = bothTake(LIBRARY + ENTRY).result;
    const calls = (text: string): number => text.match(/_k_start_K\(\);/g)!.length;
    expect(calls(emitFragment(module, { entryPoints: true }).source)).toBe(2);
    expect(calls(emitGlslFragment(module, undefined, { entryPoints: true }).source)).toBe(2);
  });

  it('starts each variable alone, so no call writes behind a pointer argument', () => {
    const source = `"use typeshade";
const C = 1. / 0.;
let K: array<f32, 2> = [4. + 1. / C, 2.];
let J: f32 = 5. + 1. / C;
function w(a: array<f32, 2>): void { a[1] += J; }
export function h(): f32 { w(K); return K[1]; }
`;
    const { result } = bothTake(source);
    expect(result.eval('h')).toBe(7);
    expect(loweredValue(source, 'h', 'module')).toBe(7);
    const w = result.wgsl!.slice(result.wgsl!.indexOf('fn w('));
    expect(w.slice(0, w.indexOf('}'))).toContain('_k_start_J();');
    expect(w.slice(0, w.indexOf('}'))).not.toContain('_k_start_K();');
  });

  it('writes the start function of a variable that no function names', () => {
    const { wgsl, glsl } = bothTake(`${DECLARED}export function h(): f32 { return 1.; }
`).result;
    expect(wgsl).toContain('fn _k_start_K() {');
    expect(glsl!.library).toContain('void _k_start_K() {');
  });

  it('writes no name with two underscores in a row, which GLSL reserves', () => {
    const { glsl } = bothTake(`"use typeshade";
const C = 1. / 0.;
let _K: f32 = C;
export function _k_start_K(): f32 { return _K; }
export function _k_start_K_(): f32 { return _K; }
`).result;
    expect(glsl!.library).toContain('void _k_start_K_1() {');
    expect(glsl!.library).not.toContain('__');
  });

  it('leaves a function that does not name the variable as it is', () => {
    const source = `${LIBRARY}export function other(K: f32): f32 { return K * 2.; }
`;
    const { wgsl } = bothTake(source).result;
    expect(wgsl).toContain('fn other(K: f32) -> f32 {\n  return (K * 2.0);\n}');
  });

  it('keeps the initializer of a variable that needs no run time', () => {
    const { wgsl, glsl } = bothTake(`"use typeshade";
let K: f32 = 1.5;
export function h(): f32 { return K; }
`).result;
    expect(wgsl).toContain('var<private> K: f32 = 1.5;');
    expect(glsl!.library).toBe('float K = 1.5;\nfloat h() {\n  return K;\n}\n');
  });

  it('gives the generated names no name of the module', () => {
    const { wgsl } = bothTake(`${DECLARED}export function _k_start_K(): f32 { return K; }
`).result;
    expect(wgsl).toContain('fn _k_start_K_() {');
    expect(wgsl).toContain('fn _k_start_K() -> f32 {\n  _k_start_K_();');
  });

  it('gives the generated names no name of a host symbol', () => {
    const { module } = bothTake(
      `${DECLARED}declare function _k_start_K(): f32;
declare const _k_started_K: extern<f32>;
export function h(): f32 { return K + _k_start_K() + _k_started_K; }
`,
      { allowedWarnings: ['Backend emit failed: the module needs host symbols'] },
    ).result;
    for (const text of [emitFragment(module).source, emitGlslFragment(module).source]) {
      expect(text).toContain('_k_start_K_();');
      expect(text).toContain('_k_started_K_ = true;');
    }
  });

  it('starts a static field, a held function and a double on both targets', () => {
    const source = `"use typeshade";
const C = 1. / 0.;
class A { static K: f32 = C; static bump(): void { A.K += 1.; } }
const twice = (x: f32): f32 => x * 2.;
let o: f64 = f64(1e38) * 10.;
export function h(): f32 { A.bump(); return twice(A.K) + f32(o); }
`;
    const { result } = bothTake(source);
    for (const text of [result.wgsl!, result.glsl!.library!]) {
      expect(text).toContain('_k_start_A_K();');
      expect(text).toContain('_k_start_o();');
    }
  });

  it('keeps each call and each name through obfuscate', () => {
    const { module } = bothTake(LIBRARY).result;
    const renames = new Map<string, string>();
    const text = emitModule(module, { plugins: obfuscate({ renames }) });
    const start = renames.get('_k_start_K')!;
    expect(text.split(`${start}()`)).toHaveLength(3);
    expect(text).toContain('var<private>_k_started_K:bool=false;');
    expect(text).toContain('_k_started_K=true;K=');
  });

  it('starts a late variable in a function that holds raw text, which may name it', () => {
    const { module } = bothTake(LIBRARY + ENTRY).result;
    const raw = {
      ...module,
      funcs: module.funcs.map((fn) =>
        fn.name === 'h'
          ? { ...fn, body: [{ s: 'raw' as const, wgsl: 'return K;', glsl: 'return K;' }] }
          : fn,
      ),
    };
    const wgsl = emitFragment(raw, { entryPoints: true }).source;
    const glsl = emitGlslFragment(raw, undefined, { entryPoints: true }).source;
    expect(wgsl).toContain('fn h() -> f32 {\n  _k_start_K();\n  return K;\n}');
    expect(glsl).toContain('float h() {\n  _k_start_K();\n  return K;\n}');
  });
});
