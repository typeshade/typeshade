// Verifies: Rule 11.7, Rule 11.8, Rule 11.11 (docs/language-design.md; traced in reqs/).
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { mock } from 'bun:test';
import * as glContextModule from '../../core/gl-context.js';
import * as cpuInBuildModule from '../../core/cpu-in-build.js';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { hostFace } from './host-face.js';

const webgl = vi.hoisted(() => ({ context: null as unknown }));
const glContextReal = { ...glContextModule };
mock.module('../../core/gl-context.js', () => ({
  ...glContextReal,
  glContext: () => webgl.context,
}));
const cpuInBuildReal = { ...cpuInBuildModule };
mock.module('../../core/cpu-in-build.js', () => ({ CPU_IN_BUILD: false }));

const RUNTIME = resolve(__dirname, '../../runtime/host/runtime.ts');
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  mock.module('../../core/cpu-in-build.js', () => ({ ...cpuInBuildReal }));
  configure({});
});
let configure: typeof import('../../runtime.js').configure;
beforeAll(async () => {
  ({ configure } = await import('../../runtime.js'));
});
afterEach(() => {
  webgl.context = null;
  configure({});
});

const SOURCE = `"use typeshade";
export function ramp(size: u32, out: f32[]) {
  for (let i: u32 = 0; i < size; i++) {
    out[i] = f32(i) * 0.5;
  }
}
export function half(x: f32): f32 { return x * 0.5; }
`;

async function load(): Promise<{
  ramp: (size: number, out: Float32Array) => Promise<unknown>;
  half: (x: number) => number;
}> {
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-gpu-only-'));
  dirs.push(dir);
  const face = hostFace(SOURCE, {
    fileName: '/app/m.shade.ts',
    runtime: RUNTIME,
    glModule: './m.gl.mjs',
    tiers: ['webgpu', 'webgl2'],
  });
  expect(face.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  expect(face.code).not.toContain('"ramp": function');
  writeFileSync(join(dir, 'm.shade.mjs'), face.code!);
  writeFileSync(join(dir, 'm.gl.mjs'), face.gl!);
  return (await import(/* @vite-ignore */ pathToFileURL(join(dir, 'm.shade.mjs')).href)) as never;
}

function stubGl(): { gl: WebGL2RenderingContext; draws: () => number } {
  let draws = 0;
  const calls: Record<string, (...a: unknown[]) => unknown> = {
    checkFramebufferStatus: () => 1,
    getError: () => 0,
    getShaderParameter: () => true,
    getProgramParameter: () => true,
    getUniformLocation: (_p, name) => name,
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
  return { gl, draws: () => draws };
}

describe('a kernel call through a face with no CPU form, in a build with no CPU tier (change 0195)', () => {
  it('runs its loop on WebGL2, from the host form of its range', async () => {
    const m = await load();
    const stub = stubGl();
    webgl.context = stub.gl;
    configure({ prefer: ['webgl2'] });
    await m.ramp(4, new Float32Array(4));
    expect(stub.draws()).toBe(1);
  });

  it('calls an exported helper on the host with no tier open', async () => {
    const m = await load();
    expect(m.half(5)).toBe(2.5);
  });

  it('refuses a call with no GPU, and names the tier the build left out', async () => {
    const m = await load();
    configure({ prefer: ['webgl2', 'cpu'] });
    await expect(m.ramp(2, new Float32Array(2))).rejects.toThrow(
      /ramp\(\): no tier it may use can run it \(webgl2: there is no WebGL2 context; cpu: not in this build\)/,
    );
  });

  it('skips the CPU tier a configure names, with the same words', async () => {
    const m = await load();
    configure({ prefer: ['cpu'] });
    await expect(m.ramp(2, new Float32Array(2))).rejects.toThrow(
      /no tier it may use can run it \(cpu: not in this build\)/,
    );
  });
});
