import { afterAll, afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { hostFace } from '../../compiler/ts/host-face.js';
import { configure } from '../../core/resident.js';

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const SOURCE = `"use typeshade";
@fragment export function paint(p: builtin<"position">): vec4 { return vec4(1., 0., 0., 1.); }
`;

function device(scopes: { open: number }, failures: { passes: number }) {
  const pass = { setPipeline() {}, setBindGroup() {}, draw() {}, end() {} };
  return {
    features: new Set<string>(),
    limits: {},
    lost: new Promise<never>(() => undefined),
    queue: {
      submit() {},
      writeBuffer() {},
      writeTexture() {},
      onSubmittedWorkDone: async () => undefined,
    },
    createBuffer: (d: { size: number }) => ({
      size: d.size,
      mapAsync: async () => undefined,
      getMappedRange: () => new ArrayBuffer(d.size),
      unmap() {},
      destroy() {},
    }),
    createTexture: () => ({ createView: () => ({}), destroy() {} }),
    createSampler: () => ({}),
    createShaderModule: () => ({ getCompilationInfo: async () => ({ messages: [] }) }),
    createBindGroupLayout: () => ({}),
    createPipelineLayout: () => ({}),
    createBindGroup: () => ({}),
    createRenderPipelineAsync: async () => ({ getBindGroupLayout: () => ({}) }),
    createCommandEncoder: () => ({
      beginRenderPass: () => {
        if (failures.passes-- > 0) throw new Error('no pass');
        return pass;
      },
      finish: () => ({}),
    }),
    pushErrorScope: () => void scopes.open++,
    popErrorScope: async () => {
      scopes.open--;
      return null;
    },
  };
}

const g = globalThis as Record<string, unknown>;
const saved: Record<string, unknown> = {};
beforeEach(() => {
  saved['OffscreenCanvas'] = g['OffscreenCanvas'];
});
afterEach(() => {
  if (saved['OffscreenCanvas'] === undefined) delete g['OffscreenCanvas'];
  else g['OffscreenCanvas'] = saved['OffscreenCanvas'];
  configure({ runtime: null });
  configure({ prefer: ['webgpu', 'webgl2', 'cpu'], fp64Flavor: 'auto' });
});

describe('the validation scope of a WebGPU draw', () => {
  it('is closed when the pass of the draw throws', async () => {
    const scopes = { open: 0 };
    const native = device(scopes, { passes: 1 });
    class Canvas {
      width = 4;
      height = 1;
      getContext(): unknown {
        return { configure() {}, getCurrentTexture: () => ({ createView: () => ({}) }) };
      }
    }
    g['OffscreenCanvas'] = Canvas;
    configure({ runtime: { device: native } });
    const f = hostFace(SOURCE, {
      fileName: '/app/m.shade.ts',
      runtime: resolve(__dirname, './runtime.ts'),
    });
    const dir = mkdtempSync(join(tmpdir(), 'typeshade-draw-scopes-'));
    dirs.push(dir);
    const file = join(dir, 'm.shade.mjs');
    writeFileSync(file, f.code!);
    const m = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as {
      paint(c: unknown): Promise<void>;
    };
    await expect(m.paint(new Canvas())).rejects.toThrow('no pass');
    expect(scopes.open).toBe(0);
  });
});
