// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { bothTake } from '../../testing/both-halves.js';
import { hostFace } from './host-face.js';

const RUNTIME = resolve(__dirname, '../../runtime/host/runtime.ts');
const HEADER = '"use typeshade";\n';
const NAMES = ['_k', '_kc', '_live', '_gid', '_nwg', '_wid', '_out'];

const SHAPES: Readonly<Record<string, (n: string) => string>> = {
  'a local before the loop': (n) =>
    `export function k(a: array<f32>, out: array<f32>): void { let ${n} = 2.; for (let i: u32 = 0; i < out.length; i++) { out[i] = a[i] + ${n}; } }`,
  'a local in the loop': (n) =>
    `export function k(a: array<f32>, out: array<f32>): void { for (let i: u32 = 0; i < out.length; i++) { let ${n} = a[i] * 2.; out[i] = ${n} + 1.; } }`,
  'a local that the loop assigns': (n) =>
    `export function k(a: array<f32>, out: array<f32>): void { for (let i: u32 = 0; i < out.length; i++) { let ${n} = 0.; ${n} += a[i]; ${n} += 1.; out[i] = ${n}; } }`,
  'the counter of the loop': (n) =>
    `export function k(a: array<f32>, out: array<f32>): void { for (let ${n}: u32 = 0; ${n} < out.length; ${n}++) { out[${n}] = a[${n}] + 1.; } }`,
  'the counter of an inner loop': (n) =>
    `export function k(a: array<f32>, out: array<f32>): void { for (let i: u32 = 0; i < out.length; i++) { let s = 0.; for (let ${n}: u32 = 0; ${n} < 3; ${n}++) { s += a[(i + ${n}) % a.length]; } out[i] = s; } }`,
  'a local before two loops': (n) =>
    `export function k(a: array<f32>, out: array<f32>): void { let ${n} = 3.; for (let i: u32 = 0; i < out.length; i++) { out[i] = a[i] + ${n}; } for (let j: u32 = 0; j < out.length; j++) { out[j] = out[j] * ${n}; } }`,
  'a scalar parameter': (n) =>
    `export function k(a: array<f32>, out: array<f32>, ${n}: f32): void { for (let i: u32 = 0; i < out.length; i++) { out[i] = a[i] + ${n}; } }`,
  'an array parameter': (n) =>
    `export function k(${n}: array<f32>, out: array<f32>): void { for (let i: u32 = 0; i < out.length; i++) { out[i] = ${n}[i] + 1.; } }`,
  'a module constant': (n) =>
    `const ${n}: f32 = 2.;\nexport function k(a: array<f32>, out: array<f32>): void { for (let i: u32 = 0; i < out.length; i++) { out[i] = a[i] + ${n}; } }`,
  'a helper parameter': (n) =>
    `function h(${n}: f32): f32 { let t = ${n} * 2.; return t; }\nexport function k(a: array<f32>, out: array<f32>): void { for (let i: u32 = 0; i < out.length; i++) { out[i] = h(a[i]); } }`,
  'a helper local': (n) =>
    `function h(x: f32): f32 { let ${n} = x * 2.; return ${n}; }\nexport function k(a: array<f32>, out: array<f32>): void { for (let i: u32 = 0; i < out.length; i++) { out[i] = h(a[i]); } }`,
};

function facesOf(source: string, fuse: boolean): { wgsl: string; glLoops: number } {
  const program = HEADER + source;
  bothTake(program);
  const face = hostFace(program, { fileName: '/app/m.shade.ts', runtime: RUNTIME, fuse });
  expect(face.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const kernel = face.exports?.find((e) => e.kind === 'kernel')?.face as unknown as {
    noGpu?: string;
    noWebgl2?: string;
    gpu?: { wgsl: string };
    gl?: { loops: unknown[] };
  };
  expect(kernel.noGpu).toBeUndefined();
  expect(kernel.noWebgl2).toBeUndefined();
  return { wgsl: kernel.gpu!.wgsl, glLoops: kernel.gl!.loops.length };
}

describe('a name the kernel lowering adds never takes an authored name (Rule 3.2, #2139)', () => {
  for (const [shape, program] of Object.entries(SHAPES)) {
    for (const fuse of [false, true]) {
      it(`${shape}${fuse ? ' on the fuse path' : ''}: the kernel keeps the WebGPU and WebGL2 tiers`, () => {
        for (const name of NAMES) {
          const { glLoops } = facesOf(program(name), fuse);
          expect(glLoops, name).toBeGreaterThan(0);
        }
      });
    }
  }

  it('the authored local takes a fresh spelling and the entry keeps its own name', () => {
    const { wgsl } = facesOf(SHAPES['a local in the loop']!('_k'), false);
    expect(wgsl).toContain('let _k = (_gid.x');
    expect(wgsl).toContain('let _k_1 = ');
  });

  it('a fresh spelling skips an authored name that already has it', () => {
    const { wgsl } = facesOf(
      `export function k(a: array<f32>, out: array<f32>): void { for (let i: u32 = 0; i < out.length; i++) { let _k = a[i]; let _k_1 = _k * 2.; out[i] = _k_1; } }`,
      false,
    );
    expect(wgsl).toContain('let _k_2 = ');
    expect(wgsl).toContain('let _k_1 = ');
  });
});
