// Verifies: Rule 7.1, Rule 7.2 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compile } from './compile.js';
import { TS_CODES } from './codes.js';
import { compileModule } from '../../core/oracle.js';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import { bothTake } from '../../testing/both-halves.js';

const source = (body: string): string => `"use typeshade";\n${body}\n`;

function bothHalves(body: string): { compiled: string[]; result: ReturnType<typeof compile> } {
  const src = source(body);
  const result = compile(src, { fileName: 'sw.shade.ts' });
  const compiled = result.diagnostics.map((d) => `${d.code} ${d.message}`);
  const service = createTypeshadeLanguageService();
  service.openDocument('sw.shade.ts', src);
  const edited = service.getDiagnostics('sw.shade.ts').map((d) => `${String(d.code)} ${d.message}`);
  expect(edited, 'the editor reads the program as the compiler does').toEqual(compiled);
  return { compiled, result };
}

function run(result: ReturnType<typeof compile>, fn: string, ...args: unknown[]): unknown {
  const oracle = compileModule(result.module).fns[fn]!(...(args as never[]));
  const js = compileModuleJs(result.module).fns[fn]!(...(args as never[]));
  expect(js, 'the two CPU tiers agree').toEqual(oracle);
  return oracle;
}

const fnText = (text: string, head: string): string => {
  const at = text.indexOf(head);
  expect(at, `"${head}" is in the emitted text`).toBeGreaterThanOrEqual(0);
  return text.slice(at, text.indexOf('\n}\n', at) + 2);
};

describe('a multi-component swizzle target (change 0106)', () => {
  const REGRESSIONS = `export function f(s: f32): vec4f {
  let d = vec2f(2. * s, 3. * s);
  d.xy *= d.yx;
  let e = vec2f(2. * s, 3. * s);
  e.yx *= vec2f(0.5, 2.);
  return vec4f(d, e);
}
@fragment export function fs(uv: location<0, vec2f>): vec4f {
  return f(uv.x);
}`;

  it('reads the old components before any write: d.xy *= d.yx is (6, 6), e.yx *= … is (4, 1.5)', () => {
    const { compiled, result } = bothHalves(REGRESSIONS);
    expect(compiled).toEqual([]);
    expect(run(result, 'f', 1)).toEqual([6, 6, 4, 1.5]);
  });

  it('emits a let and one write per component on WGSL and GLSL ES 3.00, with no extension', () => {
    const { result } = bothHalves(REGRESSIONS);
    const wgsl = result.wgsl ?? '';
    expect(wgsl).not.toContain('swizzle_assignment');
    const f = fnText(wgsl, 'fn fs(');
    expect(f).not.toMatch(/\.(xy|yx)\s*[*+\-/]?=/);
    expect(f).toMatch(
      /let (\w*sw\w*) = \((\w+)\.xy \* \2\.yx\);\s*\2\.x = \1\.x;\s*\2\.y = \1\.y;/,
    );
    expect(f).toMatch(
      /let (\w*sw\w*) = \((\w+)\.yx \* vec2<f32>\(0\.5, 2\.0\)\);\s*\2\.y = \1\.x;\s*\2\.x = \1\.y;/,
    );
    const glsl = result.glsl?.fragment ?? '';
    const g = fnText(glsl, 'void main(');
    expect(g).not.toMatch(/\.(xy|yx)\s*[*+\-/]?=/);
    expect(g).toMatch(/\w+\.x = \w+\.x;/);
  });

  it('takes = and each compound operator, with a vector or a scalar on the right', () => {
    const { compiled, result } = bothHalves(`export function f(): vec4f {
  let a = vec4f(1., 2., 3., 4.);
  a.zx = vec2f(10., 20.);
  a.yw += vec2f(1., 2.);
  a.xyz -= 1.;
  a.wz *= 2.;
  a.xy /= vec2f(2., 4.);
  return a;
}`);
    expect(compiled).toEqual([]);
    expect(run(result, 'f')).toEqual([9.5, 0.5, 18, 12]);
  });

  it('takes the compound form on an integer vector', () => {
    const { compiled, result } = bothHalves(`export function f(): vec3u {
  let a = vec3u(12, 10, 7);
  a.zy += u32(1);
  a.xz -= vec2u(2, 3);
  return a;
}`);
    expect(compiled).toEqual([]);
    expect(run(result, 'f')).toEqual([10, 11, 5]);
  });

  it('writes a swizzle of a field and of an element of a local array', () => {
    const { compiled, result } = bothHalves(`interface P { pos: vec3f; w: f32 }
export function f(k: u32): vec4f {
  let p: P = { pos: vec3f(1., 2., 3.), w: 0. };
  p.pos.zx = vec2f(7., 8.);
  let a: array<vec2f, 2> = [vec2f(1., 2.), vec2f(3., 4.)];
  a[k].yx += vec2f(10., 20.);
  return vec4f(p.pos.x, p.pos.z, a[1].x, a[1].y);
}`);
    expect(compiled).toEqual([]);
    expect(run(result, 'f', 1)).toEqual([8, 7, 23, 14]);
  });

  it('reads an index that calls once, before the right-hand side', () => {
    const { compiled, result } = bothHalves(`let n: u32 = 0;
function next(): u32 {
  n = n + 1;
  return n - 1;
}
export function f(): vec4f {
  let a: array<vec2f, 2> = [vec2f(1., 2.), vec2f(3., 4.)];
  a[next()].xy += vec2f(f32(n), 10.);
  return vec4f(a[0], f32(n), a[1].x);
}`);
    expect(compiled).toEqual([]);
    expect(run(result, 'f')).toEqual([2, 12, 1, 3]);
    const f = fnText(result.wgsl ?? '', 'fn f(');
    expect(f.match(/\bnext\(/g)?.length, 'next is called once').toBe(1);
  });

  it('writes through a storage<…, "read_write"> element and a workgroup vector', () => {
    const { compiled, result } = bothHalves(`declare const buf: storage<array<vec4f>, "read_write">;
let shared: workgroup<vec2f>;
@compute([1]) export function main(gid: builtin<"global_invocation_id">) {
  buf[gid.x].wy = vec2f(5., 6.);
  shared.yx = vec2f(1., 2.);
  buf[gid.x].xz += shared;
}`);
    expect(compiled).toEqual([]);
    const main = fnText(result.wgsl ?? '', 'fn main(');
    expect(main).toMatch(/buf\[(\w+)\]\.w = [^;]+;\s*buf\[\1\]\.y = /);
    expect(main).not.toMatch(/\.(wy|yx|xz)\s*[+]?=/);
  });

  it('lets a kernel function write a swizzle of its element, on the GPU and the CPU tier', () => {
    const { compiled, result } = bothHalves(`export function swap(v: array<vec2f>) {
  for (let i: u32 = 0; i < v.length; i++) {
    v[i].yx = v[i];
  }
}`);
    expect(compiled, 'the proof accepts the component stores').toEqual([]);
    const v = [
      [1, 2],
      [3, 4],
    ];
    compileModule(result.module).fns['swap']!(v as never);
    expect(v).toEqual([
      [2, 1],
      [4, 3],
    ]);
  });
});

describe('what stays refused (change 0106)', () => {
  it('refuses a swizzle that names a component twice, naming it, on both halves', () => {
    const { compiled } = bothHalves(`export function f(a: vec2f): vec3f {
  let d = vec3f(1., 2., 3.);
  d.xx = a;
  d.yxy += vec3f(1.);
  return d;
}`);
    expect(compiled).toEqual([
      `${TS_CODES.ASSIGN_TARGET} Cannot assign to the swizzle ".xx" — it names ".x" twice, so two writes would land on one component. Name each component once.`,
      `${TS_CODES.ASSIGN_TARGET} Cannot assign to the swizzle ".yxy" — it names ".y" twice, so two writes would land on one component. Name each component once.`,
    ]);
  });

  it('keeps a repeated swizzle TS8018 on a read binding, and a valid one TS8005', () => {
    const result = compile(
      source(`declare const ro: storage<array<vec2f>, "read">;
@compute([1]) export function main(gid: builtin<"global_invocation_id">) {
  ro[gid.x].xx = vec2f(1.);
  ro[gid.x].xy = vec2f(1.);
}`),
      { fileName: 'sw.shade.ts' },
    );
    expect(result.diagnostics.map((d) => d.code)).toEqual([
      TS_CODES.ASSIGN_TARGET,
      TS_CODES.CONST_ASSIGN,
    ]);
  });

  it('writes the lanes of an emulated double through a swizzle', () => {
    const { result } = bothTake(`"use typeshade";
export function f(): vec2f64 {
  let d = vec2f64(f64(1), f64(2));
  d.yx = vec2f64(f64(3), f64(4));
  return d;
}`);
    expect(compileModuleJs(result.module).fns.f!()).toEqual([4, 3]);
  });
});
