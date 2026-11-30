import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { hostFace } from './host-face.js';
import { array } from '../../runtime.js';
import { configure, residentState } from '../../core/resident.js';
import { webgpuRuntimeOf } from '../../core/host-draw.js';

const RUNTIME = resolve(__dirname, '../../core/host-runtime.ts');
const RENDER_ATTACHMENT = 16;
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const SOURCE = `"use typeshade";
declare const tex: texture_2d<f32>;
declare const smp: sampler;
@fragment export function look(p: builtin<"position">): vec4 { return textureSample(tex, smp, p.xy); }
@fragment export function shout(p: builtin<"position">): vec4 {
  console.log("x", p.x);
  return vec4(1., 0., 0., 1.);
}
class Zoom { cx: f64; scale: f64; }
declare const zoom: uniform<Zoom>;
declare const data: storage<array<f32>>;
@fragment export function deep(p: builtin<"position">): vec4 {
  const x: f64 = zoom.cx + f64(p.x) * zoom.scale;
  return vec4(f32(fract(x * 1000)) * data[0], 0, 0, 1);
}
`;

async function load(source: string): Promise<Record<string, unknown>> {
  const f = hostFace(source, { fileName: '/app/m.shade.ts', runtime: RUNTIME, console: 'gpu' });
  expect(f.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-draw-webgpu-'));
  dirs.push(dir);
  const file = join(dir, 'm.shade.mjs');
  writeFileSync(file, f.code!);
  return (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Record<string, unknown>;
}

interface Options {
  readonly compile?: readonly { type: string; message: string }[];
  readonly pipelineFails?: boolean;
  readonly noContext?: boolean;
}

function fakeGpu(options: Options = {}) {
  const log: string[] = [];
  const modules: string[] = [];
  const pipelines: { vertex: string; fragment: string }[] = [];
  const passes: { clear: unknown; load: unknown; draws: unknown[][] }[] = [];
  const submits: number[] = [];
  const uploads: unknown[] = [];
  const textures = { made: 0, destroyed: 0 };
  const state = { failures: options.pipelineFails === true ? 1 : 0, compile: options.compile };
  const queue = {
    submit: () => {
      submits.push(passes.length);
    },
    writeBuffer: () => undefined,
    writeTexture: (_t: unknown, data: unknown) => void uploads.push(data),
    copyExternalImageToTexture: () => undefined,
    onSubmittedWorkDone: () => new Promise<never>(() => undefined),
  };
  const native = {
    features: new Set<string>(),
    limits: {},
    lost: new Promise<never>(() => undefined),
    queue,
    createBuffer: (d: { size: number }) => ({
      size: d.size,
      mapAsync: async () => undefined,
      getMappedRange: () => new ArrayBuffer(d.size),
      unmap: () => undefined,
      destroy: () => void log.push('destroyBuffer'),
    }),
    createTexture: (d: { usage: number }) => {
      const image = (d.usage & RENDER_ATTACHMENT) !== 0;
      if (image) textures.made++;
      return {
        createView: () => ({}),
        destroy: () => void (image && textures.destroyed++),
      };
    },
    createSampler: () => ({}),
    createShaderModule: (d: { code: string }) => {
      modules.push(d.code);
      return {
        getCompilationInfo: async () => ({
          messages: (state.compile ?? []).map((m) => ({ ...m, lineNum: 3, linePos: 4 })),
        }),
      };
    },
    createBindGroupLayout: () => ({}),
    createPipelineLayout: () => ({}),
    createBindGroup: () => ({}),
    createRenderPipelineAsync: async (d: {
      vertex: { entryPoint: string };
      fragment: { entryPoint: string };
    }) => {
      if (state.failures > 0) {
        state.failures--;
        throw new Error('pipeline failed');
      }
      pipelines.push({ vertex: d.vertex.entryPoint, fragment: d.fragment.entryPoint });
      return { getBindGroupLayout: () => ({}) };
    },
    createCommandEncoder: () => ({
      beginRenderPass: (d: { colorAttachments: { clearValue: unknown; loadOp: unknown }[] }) => {
        const pass = {
          clear: d.colorAttachments[0]!.clearValue,
          load: d.colorAttachments[0]!.loadOp,
          draws: [] as unknown[][],
        };
        passes.push(pass);
        return {
          setPipeline: () => undefined,
          setBindGroup: () => undefined,
          draw: (...a: unknown[]) => void pass.draws.push(a),
          end: () => undefined,
        };
      },
      finish: () => ({}),
    }),
    pushErrorScope: () => undefined,
    popErrorScope: async () => null,
    destroy: () => void log.push('destroyDevice'),
  };
  const configs: object[] = [];
  const contexts: string[] = [];
  class Canvas {
    width = 4;
    height = 1;
    getContext(kind: string): unknown {
      contexts.push(kind);
      if (kind !== 'webgpu' || options.noContext === true) return null;
      return {
        configure: (c: object) => void configs.push(c),
        getCurrentTexture: () => ({ createView: () => ({}) }),
      };
    }
  }
  return {
    native,
    log,
    modules,
    pipelines,
    passes,
    submits,
    uploads,
    textures,
    configs,
    contexts,
    state,
    Canvas,
  };
}

const g = globalThis as Record<string, unknown>;
class FakeImageData {
  readonly data = new Uint8ClampedArray(4);
  readonly width = 1;
  readonly height = 1;
}
const saved: Record<string, unknown> = {};
const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
beforeEach(() => {
  saved['OffscreenCanvas'] = g['OffscreenCanvas'];
  saved['ImageData'] = g['ImageData'];
  g['ImageData'] = FakeImageData;
});
afterEach(() => {
  for (const k of ['OffscreenCanvas', 'ImageData'])
    if (saved[k] === undefined) delete g[k];
    else g[k] = saved[k];
  if (navigatorDescriptor === undefined) Reflect.deleteProperty(globalThis, 'navigator');
  else Object.defineProperty(globalThis, 'navigator', navigatorDescriptor);
  configure({ runtime: null });
  configure({ prefer: ['webgpu', 'webgl2', 'cpu'], fp64Flavor: 'auto' });
});

type Draw = (c: unknown, b?: unknown) => Promise<void>;
async function setup(options: Options = {}) {
  const fake = fakeGpu(options);
  g['OffscreenCanvas'] = fake.Canvas;
  configure({ runtime: { device: fake.native } });
  const m = await load(SOURCE);
  return { fake, m, canvas: new fake.Canvas(), deep: m.deep as Draw, look: m.look as Draw };
}
const deepArgs = () => ({ zoom: { cx: 1, scale: 1 }, data: array(new Float32Array(1)) });

describe('a draw on the WebGPU tier', () => {
  it('asks the canvas for a webgpu context first and configures it opaque, on the preferred format', async () => {
    const { fake, canvas, deep } = await setup();
    await deep(canvas, deepArgs());
    expect(fake.contexts).toEqual(['webgpu']);
    expect(fake.configs).toEqual([
      { device: fake.native, format: 'bgra8unorm', alphaMode: 'opaque' },
    ]);
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { gpu: { getPreferredCanvasFormat: () => 'rgba8unorm' } },
    });
    await deep(new fake.Canvas(), deepArgs());
    expect(fake.configs[1]).toEqual({
      device: fake.native,
      format: 'rgba8unorm',
      alphaMode: 'opaque',
    });
  });

  it('records one pass that clears to opaque black and draws 3 vertices, and submits it before it resolves', async () => {
    const { fake, canvas, deep } = await setup();
    await deep(canvas, deepArgs());
    expect(fake.pipelines).toEqual([{ vertex: 'typeshade_fullscreen_vertex', fragment: 'deep' }]);
    expect(fake.passes).toHaveLength(1);
    expect(fake.passes[0]!.clear).toEqual([0, 0, 0, 1]);
    expect(fake.passes[0]!.load).toBe('clear');
    expect(fake.passes[0]!.draws.map((d) => d[0])).toEqual([3]);
    expect(fake.submits).toEqual([1]);
    expect(fake.log).not.toContain('destroyDevice');
  });

  it('shares a runtime and its pipeline between the canvases of one device, and never destroys the device', async () => {
    const { fake, deep } = await setup();
    await deep(new fake.Canvas(), deepArgs());
    await deep(new fake.Canvas(), deepArgs());
    expect(fake.pipelines).toHaveLength(1);
    expect(fake.modules).toHaveLength(1);
    expect(webgpuRuntimeOf(fake.native)).toBe(webgpuRuntimeOf(fake.native));
    expect(webgpuRuntimeOf(fakeGpu().native)).not.toBe(webgpuRuntimeOf(fake.native));
    expect(fake.log).not.toContain('destroyDevice');
  });

  it('binds a Resident as its device buffer, and not through the host copy', async () => {
    const { fake, canvas, deep } = await setup();
    const data = array(new Float32Array(1));
    expect(residentState(data)!.gpu).toBeUndefined();
    await deep(canvas, { ...deepArgs(), data });
    expect(residentState(data)!.gpu).toBeDefined();
    expect(fake.log).not.toContain('destroyDevice');
  });

  it('dispatches the integer flavor of an emulated double with no guard, and the float one with it', async () => {
    const { fake, canvas, deep } = await setup();
    await deep(canvas, deepArgs());
    configure({ fp64Flavor: 'integer' });
    await deep(new fake.Canvas(), deepArgs());
    expect(fake.modules).toHaveLength(2);
    expect(fake.modules[0]).toContain('_fp64');
    expect(fake.modules[1]).not.toContain('_fp64');
    expect(fake.modules[1]).not.toBe(fake.modules[0]);
  });

  it('refuses a module whose WGSL the device reports as an error, naming line and column', async () => {
    const { fake, canvas, deep } = await setup({
      compile: [
        { type: 'warning', message: 'only a warning' },
        { type: 'error', message: 'bad token' },
      ],
    });
    await expect(deep(canvas, deepArgs())).rejects.toThrow(
      new Error("deep: WebGPU refused the module's WGSL: line 3:4 bad token"),
    );
    expect(fake.passes).toHaveLength(0);
  });

  it('makes a pipeline again at the draw after the one that failed, and the later draw still runs', async () => {
    const { fake, canvas, deep } = await setup({ pipelineFails: true });
    await expect(deep(canvas, deepArgs())).rejects.toThrow('pipeline failed');
    await deep(canvas, deepArgs());
    expect(fake.pipelines).toHaveLength(1);
    expect(fake.passes).toHaveLength(1);
  });

  it('refuses an entry that no tier can draw, and says the canvas gave no webgpu context', async () => {
    const { canvas, deep } = await setup({ noContext: true });
    await expect(deep(canvas, deepArgs())).rejects.toThrow(
      'deep(): nothing can draw it into this canvas: the canvas hands out no webgpu context; not supported yet on the WebGL2 tier (Rule 8.24): it reaches the storage binding "data", and the WebGL2 tier does not support a storage binding in a draw yet; no 2d context.',
    );
  });

  it('uploads an image for the draw and destroys the texture the draw made', async () => {
    const { fake, canvas, look } = await setup();
    await look(canvas, { tex: new FakeImageData(), smp: { filter: 'nearest', address: 'clamp' } });
    expect(fake.textures).toEqual({ made: 1, destroyed: 1 });
  });

  it('records the console of a draw in the WGSL of the WebGPU tier', async () => {
    const { fake, canvas, m } = await setup();
    await (m.shout as Draw)(canvas, {});
    expect(fake.modules.join('\n')).toContain('_console');
  });
});
