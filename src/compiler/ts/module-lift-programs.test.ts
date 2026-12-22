// Verifies: Rule 6.5 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { afterAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { compile } from './compile.js';
import { hostFace } from './host-face.js';
import { bothTake } from '../../testing/both-halves.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';

const RUNTIME = resolve(__dirname, '../../runtime/host/runtime.ts');
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const PROGRAM_F = `"use typeshade";
const K: f32 = sqrt(-1.);
const L = K * 2;
const M: f32 = mix(0., 3e38, 3.);
let v: f32 = acos(1.5);
function readK(x: f32): f32 {
  let s = 0.;
  for (let i = 0; i < 3; i++) { s += K + L + M + x; }
  return s;
}
@vertex export function vs(i: builtin<"vertex_index">): vec4 { v = v + 1; return vec4(L, M, v, 1); }
@fragment export function fs(): vec4 { v = v + 1; return vec4(K, L, v + readK(0.5), 1); }
@compute([1]) export function plain() { v = 2.; }
`;

const body = (wgsl: string, name: string): string =>
  new RegExp(`fn ${name}\\([^]*?\\n\\}\\n`).exec(wgsl)![0];

const lets = (text: string): string[] => [...text.matchAll(/let (_k_\w+) = /g)].map((m) => m[1]!);

describe('program F: a helper and a second entry read lifted constants', () => {
  const { result } = bothTake(PROGRAM_F);

  it('starts each function with the lets of the constants it reads, in declaration order', () => {
    expect(lets(body(result.wgsl!, 'readK'))).toEqual(['_k_K', '_k_L', '_k_M']);
    expect(lets(body(result.wgsl!, 'vs'))).toEqual(['_k_K', '_k_L', '_k_M']);
    expect(lets(body(result.wgsl!, 'fs'))).toEqual(['_k_K', '_k_L']);
  });

  it('gives an entry that reads no constant no let, and every entry the assignment of the variable', () => {
    const plain = body(result.wgsl!, 'plain');
    expect(plain).not.toContain('_k_');
    for (const name of ['vs', 'fs', 'plain']) {
      expect(body(result.wgsl!, name), name).toMatch(/\n {2}v = acos\(_c\d+\);/);
    }
    expect(body(result.wgsl!, 'readK')).not.toContain('acos');
    expect(result.wgsl).toContain('var<private> v: f32;');
  });

  it('gives the oracle the module as written', () => {
    expect(result.eval('fs', [])).toEqual([NaN, NaN, NaN, 1]);
  });
});

describe('a module variable that reads a lifted constant', () => {
  it('gets the let of the constant at the start of the entry, before the assignment', () => {
    const { result } = bothTake(`"use typeshade";
const K: f32 = sqrt(-1.);
let v: f32 = K + 1.;
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(v, 0., 0., 1.); }
`);
    expect(result.wgsl).toMatch(/let _k_K = sqrt\(_c\d+\);\n {2}v = \(_k_K \+ 1\.0\);/);
    expect(result.eval('fs', [[0, 0]])).toEqual([NaN, 0, 0, 1]);
  });
});

describe('a class static and a namespace member with a run-time initializer (F10)', () => {
  it('lifts each one, and the oracle reads its value', () => {
    const { result } = bothTake(`"use typeshade";
class C { static K: f32 = sqrt(-1.); }
namespace N { export const M: f32 = exp(100.); }
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(C.K, N.M, 0, 1); }
`);
    expect(lets(result.wgsl!)).toEqual(['_k_C_K', '_k_N_M']);
    expect(result.eval('fs', [[0, 0]])).toEqual([NaN, Math.exp(100), 0, 1]);
  });
});

describe('the determinism report (surface section 38)', () => {
  it('lists the operation of a lifted constant under the name of the constant', () => {
    const { result } = bothTake(`"use typeshade";
const K: f32 = exp(100.);
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(K, 0, 0, 1); }
`);
    expect(result.determinism.map((e) => [e.op, e.count, e.where])).toEqual([['exp', 1, ['K']]]);
  });
});

describe('a lifted constant that a host or another file reads', () => {
  it('keeps the host view of an exported constant, and its value', async () => {
    const source = `"use typeshade";
export const K: f32 = sqrt(-1.);
export const E: f32 = exp(100.);
`;
    const f = hostFace(source, { fileName: '/app/m.shade.ts', runtime: RUNTIME });
    expect(f.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(f.exports!.map((e) => [e.name, e.kind])).toEqual([
      ['K', 'const'],
      ['E', 'const'],
    ]);
    const dir = mkdtempSync(join(tmpdir(), 'typeshade-lift-'));
    dirs.push(dir);
    const file = join(dir, 'm.shade.mjs');
    writeFileSync(file, f.code!);
    const host = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as {
      K: number;
      E: number;
    };
    expect(host.K).toBeNaN();
    expect(host.E).toBe(Infinity);
  });

  it('is read in another file, in both halves', () => {
    const files: Record<string, string> = {
      '/app/lib.shade.ts': `"use typeshade";\nexport const K: f32 = sqrt(-1.);\n`,
    };
    const source = `"use typeshade";
import { K } from "./lib.shade.ts";
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(K, 0, 0, 1); }
`;
    const readDocument = (path: string): string | undefined => files[path];
    const result = compile(source, { fileName: '/app/m.shade.ts', readDocument });
    const service = createTypeshadeLanguageService({ readDocument });
    service.openDocument('/app/m.shade.ts', source);
    service.openDocument('/app/lib.shade.ts', files['/app/lib.shade.ts']!);
    expect(result.diagnostics).toEqual([]);
    expect(service.getDiagnostics('/app/m.shade.ts')).toEqual([]);
    expect(service.getDiagnostics('/app/lib.shade.ts')).toEqual([]);
    expect(result.wgsl).toMatch(/let _k_\w*K = sqrt\(/);
    expect(result.eval('fs', [[0, 0]])).toEqual([NaN, 0, 0, 1]);
  });
});
