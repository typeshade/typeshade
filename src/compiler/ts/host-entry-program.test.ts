import { afterAll, afterEach, describe, expect, it, vi } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { hostFace } from './host-face.js';
import { cpuDevice } from '../../rhi/cpu.js';

const RUNTIME = resolve(__dirname, '../../runtime/host/runtime.ts');

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function load(source: string): Promise<Record<string, unknown>> {
  const f = hostFace(source, { fileName: '/app/m.shade.ts', runtime: RUNTIME });
  expect(f.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-entry-program-'));
  dirs.push(dir);
  const file = join(dir, 'm.shade.mjs');
  writeFileSync(file, f.code!);
  return (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Record<string, unknown>;
}

const SCALE = `"use typeshade";
declare const k: uniform<f32>;
declare const xs: storage<array<f32>>;
declare const ys: storage<array<f32>, "read_write">;
declare const pts: storage<array<vec2>, "read_write">;

@compute([8]) export function scale(gid: builtin<"global_invocation_id">) {
  if (gid.x >= xs.length) {
    return;
  }
  ys[gid.x] = xs[gid.x] * k;
  pts[gid.x] = vec2(f32(gid.x), xs[gid.x]);
}
`;

const MAKERS = [
  'createBuffer',
  'createTexture',
  'createSampler',
  'createShaderModule',
  'createBindGroupLayout',
  'createBindGroup',
  'createComputePipeline',
  'createRenderPipeline',
] as const;

type Proto = Record<(typeof MAKERS)[number], (...a: unknown[]) => unknown>;

describe('the entry call as a program-runtime pipeline and pass (change 0120, M4)', () => {
  it('creates no object on the device for a call that repeats its shapes, after the first makes its pipeline', async () => {
    const m = await load(SCALE);
    const scale = m.scale as (b: unknown, w: unknown) => Promise<void>;
    const xs = Float32Array.from({ length: 10 }, (_, i) => i + 0.5);
    const proto = Object.getPrototypeOf(cpuDevice()) as Proto;
    const spies = MAKERS.map((k) => vi.spyOn(proto, k));
    const counts = (): Record<string, number> =>
      Object.fromEntries(MAKERS.map((k, i) => [k, spies[i]!.mock.calls.length]));
    const ys = new Float32Array(10);
    const pts = new Float32Array(20);
    await scale({ k: 3, xs, ys, pts }, 2);
    const first = counts();
    expect(first.createShaderModule).toBe(1);
    expect(first.createComputePipeline).toBe(1);
    expect(first.createBindGroup).toBe(1);
    expect(first.createBuffer).toBeLessThanOrEqual(4);
    expect([...ys]).toEqual([...xs].map((x) => Math.fround(x * 3)));
    for (const s of spies) s.mockClear();
    for (let i = 0; i < 4; i++) {
      const again = { ys: new Float32Array(10), pts: new Float32Array(20) };
      await scale({ k: 3, xs, ...again }, 2);
      expect([...again.ys]).toEqual([...ys]);
      expect([...again.pts]).toEqual([...xs].flatMap((x, i) => [i, x]));
    }
    expect(counts()).toEqual(Object.fromEntries(MAKERS.map((k) => [k, 0])));
  });

  it('creates no object on the device for a call that repeats its shapes, when the pool holds more of its shapes than it takes', async () => {
    const wide = await load(`"use typeshade";
declare const a: storage<array<f32>, "read_write">;
declare const b: storage<array<f32>, "read_write">;
declare const c: storage<array<f32>, "read_write">;
declare const d: storage<array<f32>, "read_write">;

@compute([4]) export function fill(gid: builtin<"global_invocation_id">) {
  if (gid.x >= a.length) {
    return;
  }
  a[gid.x] = 1.0;
  b[gid.x] = 2.0;
  c[gid.x] = 3.0;
  d[gid.x] = 4.0;
}
`);
    const arrays = { a: new Float32Array(4), b: new Float32Array(4) };
    await (wide.fill as (b: unknown, w: unknown) => Promise<void>)(
      { ...arrays, c: new Float32Array(4), d: new Float32Array(4) },
      1,
    );
    expect([...arrays.b]).toEqual([2, 2, 2, 2]);
    const m = await load(SCALE);
    const scale = m.scale as (b: unknown, w: unknown) => Promise<void>;
    const xs = Float32Array.from({ length: 10 }, (_, i) => i + 0.5);
    await scale({ k: 3, xs, ys: new Float32Array(10), pts: new Float32Array(20) }, 2);
    const proto = Object.getPrototypeOf(cpuDevice()) as Proto;
    const spies = MAKERS.map((k) => vi.spyOn(proto, k));
    for (let i = 0; i < 4; i++) {
      const again = { ys: new Float32Array(10), pts: new Float32Array(20) };
      await scale({ k: 3, xs, ...again }, 2);
      expect([...again.ys]).toEqual([...xs].map((x) => Math.fround(x * 3)));
    }
    const counts = Object.fromEntries(MAKERS.map((k, i) => [k, spies[i]!.mock.calls.length]));
    expect(counts).toEqual(Object.fromEntries(MAKERS.map((k) => [k, 0])));
  });

  it('computes an f64 on the host doubles it was given, with no bytes between', async () => {
    const m = await load(`"use typeshade";
declare const xs: storage<array<f64>>;
declare const ys: storage<array<f64>, "read_write">;

@compute([4]) export function twice(gid: builtin<"global_invocation_id">) {
  if (gid.x >= xs.length) {
    return;
  }
  ys[gid.x] = xs[gid.x] * f64(2);
}
`);
    const xs = Float64Array.of(0.1, 1 / 3, Math.PI, 1e-300);
    const ys = new Float64Array(4);
    await (m.twice as (b: unknown, w: unknown) => Promise<void>)({ xs, ys }, 1);
    expect([...ys]).toEqual([...xs].map((x) => x * 2));
  });
});
