// Verifies: Rule 8.20, Rule 8.21, Rule 11.7, Rule 11.11 (docs/language-design.md; traced in reqs/).
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { hostFace } from '../host-face.js';
import { bothHalves } from '../../../testing/both-halves.js';
import { cpuForm } from '../../../core/cpu-form.js';
import { createCodegenRuntime } from '../../../core/cpu-codegen-full-runtime.js';
import { configure } from '../../../core/resident.js';

const RUNTIME = resolve(__dirname, '../../../runtime/host/runtime.ts');
const CPU_SPECIFIER = './m.cpu.mjs';
const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
afterEach(() => configure({}));

const SOURCE = `"use typeshade";
export const LIMIT: f32 = 4.5;
export function helper(x: f32): f32 { return x * 3.; }
export function wave(xs: array<f32>, out: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = sin(xs[i]) * helper(xs[i]); }
}
export function scale(out: array<f32>, xs: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = xs[i] * 2.; }
}
@fragment export function paint(): vec4 { return vec4(1., 0., 0., 1.); }
`;

const OVERRIDES = `"use typeshade";
const WORK: override<u32> = 4;
const GAIN: override<f32> = 2.;
declare const src: storage<array<f32>>;
declare const dst: storage<array<f32>, "read_write">;
@compute([WORK, 1]) export function gain(gid: builtin<"global_invocation_id">) {
  if (gid.x >= src.length) return;
  dst[gid.x] = src[gid.x] * GAIN;
}
`;

const SINE_HOST = `"use typeshade";
export function sine(x: f32): f32 { return sin(x); }
export function scale(out: array<f32>, xs: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = xs[i] * 2.; }
}
`;

const face = (source: string, split: boolean) =>
  hostFace(source, {
    fileName: '/x/m.shade.ts',
    runtime: RUNTIME,
    ...(split ? { cpuModule: CPU_SPECIFIER } : {}),
  });

describe('the face of a module whose CPU-tier form is a second module (change 0195, design 1)', () => {
  const whole = face(SOURCE, false);
  const split = face(SOURCE, true);

  it('keeps the host form in the module, and moves the body of each entry and kernel out', () => {
    for (const name of ['helper', 'scale__range0', 'wave__range0'])
      expect(split.code).toContain(`"${name}": function`);
    for (const name of ['scale', 'wave', 'paint'])
      expect(split.code).not.toContain(`"${name}": function`);
    expect(split.cpu).toContain('export default function ($)');
    for (const name of ['scale', 'wave', 'paint'])
      expect(split.cpu).toContain(`"${name}": function`);
    expect(split.cpu).not.toContain('"helper": function');
  });

  it('imports the second module lazily, through the runtime, and not at load', () => {
    expect(split.code).toContain(`load: __ts_rt.cpuForm($, () => import("${CPU_SPECIFIER}"))`);
    expect(split.code).not.toMatch(/^import .*m\.cpu\.mjs/m);
  });

  it('runs the host form on the runtime without libm, and the CPU form on the full tables', () => {
    expect(split.code).toContain('createHostRuntime');
    expect(split.code).not.toContain('createCodegenRuntime');
    expect(split.cpu).toContain('__ts_rt.withFullTables($);');
    expect(split.cpu).toContain('$.B["sin"]');
    expect(split.code).not.toContain('$.B["sin"]');
  });

  it('keeps the full runtime when the host form itself calls a builtin that reads libm', () => {
    const sine = face(SINE_HOST, true);
    expect(sine.code).toContain('createCodegenRuntime');
    expect(sine.cpu).toContain('"scale": function');
  });

  it('writes the same view and the same exports, so tshc sync and the plugin agree', () => {
    expect(split.view).toBe(whole.view);
    expect(split.exports).toEqual(whole.exports);
  });

  it('writes the whole form into the module when no second module is named', () => {
    expect(whole.code).toContain('"scale": function');
    expect(whole.cpu).toBeUndefined();
    expect(whole.code).not.toContain('cpuForm');
  });

  it('writes no CPU-tier form at all when the tiers leave out the CPU tier', () => {
    const gpu = hostFace(SOURCE, {
      fileName: '/x/m.shade.ts',
      runtime: RUNTIME,
      cpuModule: CPU_SPECIFIER,
      tiers: ['webgpu', 'webgl2'],
    });
    expect(gpu.cpu).toBeUndefined();
    expect(gpu.code).not.toContain('cpuForm');
    expect(gpu.code).toBe(
      hostFace(SOURCE, { fileName: '/x/m.shade.ts', runtime: RUNTIME, tiers: ['webgpu', 'webgl2'] })
        .code,
    );
  });

  it('is a program both halves take: the split changes no name an author writes', () => {
    const halves = bothHalves(SOURCE, { fileName: '/x/m.shade.ts' });
    expect(halves.compiler).toEqual([]);
    expect(halves.editor).toEqual([]);
  });
});

interface Loaded {
  readonly m: Record<string, unknown>;
  readonly loads: () => number;
}

let counter = 0;

async function load(source: string, split: boolean, block = false): Promise<Loaded> {
  const generated = face(source, split);
  expect(generated.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-cpu-form-'));
  dirs.push(dir);
  const key = `__typeshadeCpuLoads${counter++}`;
  const exposed = '\nexport { __ts_m as __cpu };\n';
  writeFileSync(join(dir, 'm.shade.mjs'), `${generated.code!}${exposed}`);
  if (generated.cpu !== undefined)
    writeFileSync(
      join(dir, 'm.cpu.mjs'),
      `globalThis.${key} = (globalThis.${key} ?? 0) + 1;\n${block ? 'await new Promise(() => {});\n' : ''}${generated.cpu}`,
    );
  const m = (await import(
    /* @vite-ignore */ pathToFileURL(join(dir, 'm.shade.mjs')).href
  )) as Record<string, unknown>;
  return { m, loads: () => (globalThis as unknown as Record<string, number>)[key] ?? 0 };
}

type Call = (...a: unknown[]) => Promise<unknown>;

describe('a module whose CPU-tier form loads when the CPU tier first runs it (change 0195)', () => {
  beforeEach(() => configure({ prefer: ['cpu'] }));

  it('loads nothing with the module, and none for a helper or a constant (Rules 8.20, 8.21)', async () => {
    const { m, loads } = await load(SOURCE, true, true);
    expect(loads()).toBe(0);
    expect((m['helper'] as (x: number) => number)(2)).toBe(6);
    expect(Number(m['LIMIT'])).toBe(4.5);
    expect(loads()).toBe(0);
    const f = (m['__cpu'] as { F: Record<string, unknown> }).F;
    expect(typeof f['helper']).toBe('function');
    expect(typeof f['scale__range0']).toBe('function');
    expect(f['scale']).toBeUndefined();
  });

  it('loads the form once, before the first CPU call, and the results match the whole module', async () => {
    const whole = await load(SOURCE, false);
    const lazy = await load(SOURCE, true);
    const xs = Float32Array.from({ length: 9 }, (_, i) => i * 0.37 - 1);
    const run = async (m: Record<string, unknown>, name: string): Promise<number[]> => {
      const out = new Float32Array(xs.length);
      await (m[name] as Call)(name === 'wave' ? xs : out, name === 'wave' ? out : xs);
      return [...out];
    };
    expect(lazy.loads()).toBe(0);
    for (const name of ['scale', 'wave']) {
      const want = await run(whole.m, name);
      expect(await run(lazy.m, name)).toEqual(want);
    }
    expect(lazy.loads()).toBe(1);
    await run(lazy.m, 'scale');
    expect(lazy.loads()).toBe(1);
  });

  it('loads the form of a specialized entry for each specialization, with the same bits', async () => {
    const whole = await load(OVERRIDES, false);
    const lazy = await load(OVERRIDES, true);
    const src = Float32Array.from({ length: 11 }, (_, i) => i - 4.5);
    for (const gain of [2, 3.5, -1]) {
      const a = new Float32Array(src.length);
      const b = new Float32Array(src.length);
      await (whole.m['gain'] as Call)({ src, dst: a }, [3, 1], { constants: { GAIN: gain } });
      await (lazy.m['gain'] as Call)({ src, dst: b }, [3, 1], { constants: { GAIN: gain } });
      expect([...b]).toEqual([...a]);
    }
    expect(lazy.loads()).toBe(1);
  });
});

describe('cpuForm (change 0195)', () => {
  it('installs the functions once and gives the same promise to each caller', async () => {
    const runtime = createCodegenRuntime();
    let loads = 0;
    const load = cpuForm(runtime, async () => {
      loads++;
      return { default: () => ({ f: () => 1 }) };
    });
    expect(loads).toBe(0);
    await Promise.all([load(), load()]);
    await load();
    expect(loads).toBe(1);
    expect(typeof runtime.F['f']).toBe('function');
  });

  it('tries again after a load fails', async () => {
    const runtime = createCodegenRuntime();
    let attempts = 0;
    const load = cpuForm(runtime, async () => {
      if (++attempts === 1) throw new Error('offline');
      return { default: () => ({ g: () => 2 }) };
    });
    await expect(load()).rejects.toThrow('offline');
    await load();
    expect(attempts).toBe(2);
    expect(typeof runtime.F['g']).toBe('function');
  });
});
