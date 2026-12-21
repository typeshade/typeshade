// Verifies: Rule 11.11 (docs/language-design.md; traced in reqs/).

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
  delete (globalThis as { __glModuleLoads?: number }).__glModuleLoads;
});

const SOURCE = `"use typeshade";
export function ramp(size: u32, out: f32[]) {
  for (let i: u32 = 0; i < size; i++) {
    out[i] = f32(i) * 0.5;
  }
}
`;

const loads = (): number => (globalThis as { __glModuleLoads?: number }).__glModuleLoads ?? 0;

async function load(broken = false): Promise<{
  ramp: (size: number, out: Float32Array) => Promise<unknown>;
}> {
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-lazy-gl-'));
  dirs.push(dir);
  const face = hostFace(SOURCE, {
    fileName: '/app/m.shade.ts',
    runtime: RUNTIME,
    glModule: './m.gl.mjs',
  });
  expect(face.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  writeFileSync(join(dir, 'm.shade.mjs'), face.code!);
  writeFileSync(
    join(dir, 'm.gl.mjs'),
    broken
      ? "throw new Error('chunk 404');\n"
      : `globalThis.__glModuleLoads = (globalThis.__glModuleLoads ?? 0) + 1;\n${face.gl!}`,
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

describe('a kernel call through a face whose GLSL is a second module', () => {
  it('runs on the CPU tier and on no tier before it, and never loads the GLSL', async () => {
    const m = await load();
    configure({ prefer: ['cpu'] });
    const out = new Float32Array(4);
    await m.ramp(4, out);
    expect([...out]).toEqual([0, 0.5, 1, 1.5]);
    expect(loads()).toBe(0);
  });

  it('loads no GLSL when the WebGL2 tier has no context to run it on', async () => {
    const m = await load();
    configure({ prefer: ['webgl2', 'cpu'] });
    const out = new Float32Array(2);
    await m.ramp(2, out);
    expect([...out]).toEqual([0, 0.5]);
    expect(loads()).toBe(0);
  });

  it('loads the GLSL once, when the WebGL2 tier first runs a program, and compiles its text', async () => {
    const m = await load();
    const stub = stubGl();
    webgl.context = stub.gl;
    configure({ prefer: ['webgl2'] });
    expect(loads()).toBe(0);
    await m.ramp(4, new Float32Array(4));
    expect(loads()).toBe(1);
    expect(stub.draws()).toBe(1);
    expect(
      stub.compiled.some(
        (text) => text.startsWith('#version 300 es\n') && text.includes('_dispatch'),
      ),
    ).toBe(true);
    await m.ramp(4, new Float32Array(4));
    expect(loads()).toBe(1);
    expect(stub.draws()).toBe(2);
  });

  it('runs on the next tier when the GLSL module cannot load', async () => {
    const m = await load(true);
    const stub = stubGl();
    webgl.context = stub.gl;
    configure({ prefer: ['webgl2', 'cpu'] });
    const out = new Float32Array(2);
    await m.ramp(2, out);
    expect([...out]).toEqual([0, 0.5]);
    expect(stub.draws()).toBe(0);
  });
});
