// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { hostFace } from '../compiler/ts/host-face.js';
import { bothTake } from '../testing/both-halves.js';
import { array, configure } from '../runtime.js';
import { fakeDevice } from '../runtime/testing/fake-device.js';
import type { KernelFace } from './host-kernel.js';
import { RecordedBatch } from './host-entry/recorded-batch.js';
import { onWebgl2, type KernelGlLoop } from './host-kernel-gl.js';
import { recordingGl } from '../runtime/testing/gl-names-fixtures.js';

const RUNTIME = resolve(__dirname, '../runtime/host/runtime.ts');
const dirs: string[] = [];
const uniforms: Record<string, unknown>[] = [];

function compilingDevice(): object {
  const device = fakeDevice().device as unknown as {
    createShaderModule(d: { code: string }): object;
    createComputePipelineAsync(d: object): Promise<object>;
  };
  const make = device.createShaderModule.bind(device);
  device.createShaderModule = (d) =>
    Object.assign(make(d), { getCompilationInfo: async () => ({ messages: [] }) });
  const compile = device.createComputePipelineAsync.bind(device);
  device.createComputePipelineAsync = async (d) =>
    Object.assign(await compile(d), { getBindGroupLayout: () => ({}) });
  return device;
}

beforeEach(() => {
  uniforms.length = 0;
  const add = RecordedBatch.prototype.add;
  vi.spyOn(RecordedBatch.prototype, 'add').mockImplementation(function (this: RecordedBatch, ...a) {
    const values = (a[1] as { values: Record<string, unknown> }).values;
    const args = values['f_args'] ?? values['f_args_'];
    uniforms.push({ ...(args as Record<string, unknown>) });
    return add.apply(this, a);
  });
  configure({ prefer: ['webgpu'], runtime: { device: compilingDevice() } });
});
afterEach(() => {
  vi.restoreAllMocks();
  configure({ prefer: ['webgpu', 'webgl2', 'cpu'], runtime: null });
});
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

type Kernel = (...a: unknown[]) => Promise<unknown>;

async function load(source: string): Promise<Kernel> {
  const face = hostFace(`"use typeshade";\n${source}`, {
    fileName: '/app/m.shade.ts',
    runtime: RUNTIME,
  });
  expect(face.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-renamed-fields-'));
  dirs.push(dir);
  writeFileSync(join(dir, 'm.shade.mjs'), face.code!);
  const made = (await import(/* @vite-ignore */ pathToFileURL(join(dir, 'm.shade.mjs')).href)) as {
    f: Kernel;
  };
  return made.f;
}

const given = (field: string): unknown[] => uniforms.map((u) => u[field]);

const PUSHING = `export function f(xs: array<f32>, list: array<u32>, out: array<u32>, _n: u32, _off0: u32): void {
  for (let i: u32 = 0; i < xs.length; i++) { if (xs[i] > 0.) { list.push(i + _n); } }
  for (let j: u32 = 0; j < list.length; j++) { out[j] = list[j] + _off0; }
}
`;

const HELD = `export function f(xs: array<f32>, list: array<u32>, _off0: u32): void {
  for (let i: u32 = 0; i < xs.length; i++) { if (xs[i] > 0.) { list.push(i + _off0); } }
}
`;

const REDUCING = `export function f(xs: array<f32>, sums: array<f32>, _n: u32) {
  let s = 0.;
  for (let i: u32 = 0; i < xs.length; i++) { s += xs[i]; }
  sums[0] = s + f32(_n);
}
`;

describe('the host fills a kernel scalar by the name of its field (#3525)', () => {
  it('in a loop, and in the range entry of a loop whose range the device holds', async () => {
    const f = await load(PUSHING);
    await f(Float32Array.of(1, -1), new Uint32Array(2), new Uint32Array(2), 100, 7);
    expect(uniforms.length).toBeGreaterThanOrEqual(3);
    expect(given('_n_')).toEqual(uniforms.map(() => 100));
    expect(given('_off0_')).toEqual(uniforms.map(() => 7));
  });

  it('in a call with a held length, whose WGSL has the length word too', async () => {
    const f = await load(HELD);
    const held = { array: new Uint32Array(2), length: array(new Uint32Array(1)) };
    await f(Float32Array.of(1, -1), held, 100);
    expect(uniforms.length).toBeGreaterThanOrEqual(1);
    expect(given('_off0_')).toEqual(uniforms.map(() => 100));
  });

  it('in the entry that stores what the loops reduced', async () => {
    const f = await load(REDUCING);
    await f(Float32Array.of(1, 2), new Float32Array(1), 100);
    expect(uniforms.length).toBeGreaterThanOrEqual(2);
    expect(given('_n_')).toEqual(uniforms.map(() => 100));
  });
});

describe('the face of a kernel carries the name the WGSL declares (#3538)', () => {
  it('for the uniform and the length word, and the host fills them under those names', async () => {
    const source = `const f_args: f32 = 2.;
const f_len0: u32 = 2;
${PUSHING.replace('list.push(i + _n)', 'list.push(i + _n + f_len0)')}`;
    const program = `"use typeshade";\n${source}`;
    bothTake(program);
    const face = hostFace(program, { fileName: '/app/m.shade.ts', runtime: RUNTIME });
    const gpu = (face.exports!.find((e) => e.kind === 'kernel')!.face as KernelFace).gpu!;
    for (const b of [gpu.args, ...gpu.words!.map((w) => w.binding)])
      expect(gpu.wgsl).toContain(
        `@group(${b.group}) @binding(${b.binding}) var<${b.space === 'uniform' ? 'uniform' : 'storage, read_write'}> ${b.name}:`,
      );
    expect([gpu.args.name, gpu.words![0]!.binding.name]).toEqual(['f_args_', 'f_len0_']);
    const f = await load(source);
    await f(Float32Array.of(1, -1), new Uint32Array(2), new Uint32Array(2), 100, 7);
    expect(uniforms.length).toBeGreaterThanOrEqual(3);
    expect(given('_n_')).toEqual(uniforms.map(() => 100));
  });
});

describe('the WebGL2 loop fills a scalar named like its own start uniform (#3525)', () => {
  it('gives the scalar its value and the start uniform the start', () => {
    const face = hostFace(
      `"use typeshade";
export function f(out: array<u32>, src: array<u32>, _start: u32): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = src[i] + _start; }
}
`,
      { fileName: '/app/m.shade.ts', runtime: RUNTIME },
    );
    const kernel = face.exports!.find((e) => e.kind === 'kernel')!.face as unknown as {
      gl: { loops: KernelGlLoop[] };
    };
    const { gl, calls } = recordingGl();
    const arrays = new Map([
      ['out', new Uint32Array(3)],
      ['src', new Uint32Array(3)],
    ]);
    onWebgl2(gl, kernel.gl.loops[0]!, arrays, new Map([['_start', 100]]), 0, 1, 3);
    const set = calls
      .filter(([name]) => name === 'uniform1uiv')
      .map(([, [at, words]]) => [(at as { at: string }).at, [...(words as Uint32Array)]]);
    expect(Object.fromEntries(set)).toEqual({ _start_: [100], _start: [0] });
  });
});
