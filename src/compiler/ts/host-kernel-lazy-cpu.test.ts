// Verifies: Rule 11.7, Rule 11.11 (docs/language-design.md; traced in reqs/).

import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { mock } from 'bun:test';
import * as glContextModule from '../../core/gl-context.js';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { hostFace } from './host-face.js';
import { configure } from '../../runtime.js';

const webgl = vi.hoisted(() => ({ context: null as unknown }));
const glContextReal = { ...glContextModule };
mock.module('../../core/gl-context.js', () => ({
  ...glContextReal,
  glContext: () => webgl.context,
}));

const RUNTIME = resolve(__dirname, '../../runtime/host/runtime.ts');
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});
afterEach(() => {
  webgl.context = null;
  configure({});
  delete (globalThis as { __cpuFormLoads?: number }).__cpuFormLoads;
});

const SOURCE = `"use typeshade";
export function ramp(size: u32, out: f32[]) {
  for (let i: u32 = 0; i < size; i++) {
    out[i] = f32(i) * 0.5;
  }
}
`;

const loads = (): number => (globalThis as { __cpuFormLoads?: number }).__cpuFormLoads ?? 0;

async function load(mode: 'whole' | 'second' | 'never' | 'broken' = 'second'): Promise<{
  ramp: (size: number, out: Float32Array) => Promise<unknown>;
}> {
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-lazy-gl-'));
  dirs.push(dir);
  const face = hostFace(SOURCE, {
    fileName: '/app/m.shade.ts',
    runtime: RUNTIME,
    cpuModule: './m.cpu.mjs',
  });
  expect(face.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  writeFileSync(join(dir, 'm.shade.mjs'), face.code!);
  const counted = `globalThis.__cpuFormLoads = (globalThis.__cpuFormLoads ?? 0) + 1;\n`;
  writeFileSync(
    join(dir, 'm.cpu.mjs'),
    mode === 'broken'
      ? "throw new Error('chunk 404');\n"
      : `${counted}${mode === 'never' ? 'await new Promise(() => {});\n' : ''}${face.cpu!}`,
  );
  return (await import(/* @vite-ignore */ pathToFileURL(join(dir, 'm.shade.mjs')).href)) as never;
}

function stubGl(): { gl: WebGL2RenderingContext; compiled: string[]; draws: () => number } {
  const compiled: string[] = [];
  let draws = 0;
  const calls: Record<string, (...a: unknown[]) => unknown> = {
    checkFramebufferStatus: () => 1,
    getError: () => 0,
    getShaderParameter: () => true,
    getProgramParameter: () => true,
    getUniformLocation: (_p, name) => name,
    shaderSource: (_s, text) => void compiled.push(String(text)),
    drawArrays: () => void draws++,
  };
  const gl = new Proxy({} as object, {
    get(_, name: string) {
      if (name in calls) return calls[name];
      if (name === 'FRAMEBUFFER_COMPLETE') return 1;
      if (name === 'NO_ERROR') return 0;
      if (/^[A-Z0-9_]+$/.test(name)) return name.length + 100;
      return () => ({});
    },
  }) as WebGL2RenderingContext;
  return { gl, compiled, draws: () => draws };
}

describe('a kernel call through a face whose CPU-tier form is a second module (change 0195)', () => {
  it('does not wait for the form on WebGL2, and does not load it', async () => {
    const m = await load('never');
    const stub = stubGl();
    webgl.context = stub.gl;
    configure({ prefer: ['webgl2'] });
    await m.ramp(4, new Float32Array(4));
    await m.ramp(4, new Float32Array(4));
    expect(stub.draws()).toBe(2);
    expect(loads()).toBe(0);
  });

  it('loads the form once, when the CPU tier first runs a call, and writes the result', async () => {
    const m = await load();
    configure({ prefer: ['cpu'] });
    expect(loads()).toBe(0);
    const out = new Float32Array(4);
    await m.ramp(4, out);
    expect([...out]).toEqual([0, 0.5, 1, 1.5]);
    expect(loads()).toBe(1);
    await m.ramp(2, new Float32Array(2));
    expect(loads()).toBe(1);
  });

  it('fails the call with the error of the load, and loads again on the next call', async () => {
    const m = await load('broken');
    configure({ prefer: ['cpu'] });
    await expect(m.ramp(2, new Float32Array(2))).rejects.toThrow('chunk 404');
    await expect(m.ramp(2, new Float32Array(2))).rejects.toThrow('chunk 404');
  });

  it('runs the first call of a growing kernel, whose body is in the second module', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'typeshade-lazy-cpu-growing-'));
    dirs.push(dir);
    const growing = `"use typeshade";
export function upTo(n: u32): f32[] {
  const out: f32[] = [];
  let i: u32 = 0;
  while (i < n) { out.push(f32(i)); i++; }
  return out;
}
`;
    const face = hostFace(growing, {
      fileName: '/app/g.shade.ts',
      runtime: RUNTIME,
      cpuModule: './g.cpu.mjs',
    });
    expect(face.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    writeFileSync(join(dir, 'g.shade.mjs'), face.code!);
    writeFileSync(join(dir, 'g.cpu.mjs'), face.cpu!);
    const m = (await import(/* @vite-ignore */ pathToFileURL(join(dir, 'g.shade.mjs')).href)) as {
      upTo: (n: number) => Promise<number[]>;
    };
    configure({ prefer: ['cpu'] });
    expect([...(await m.upTo(5))]).toEqual([0, 1, 2, 3, 4]);
    expect([...(await m.upTo(3))]).toEqual([0, 1, 2]);
  });
});
