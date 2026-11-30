import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { hostFace } from './host-face.js';
import { array } from '../../runtime.js';
import { createDevice } from '../../runtime/device.js';
import { RuntimeImpl } from '../../runtime/runtime.js';
import { cpuDevice } from '../../rhi/cpu.js';
import { fakeGl } from '../../rhi/webgl2-fake-gl.js';
import { configure, kernelQueue, residentState } from '../../core/resident.js';
import { callDraw, cpuRuntimeOf, samplerOn, type FragmentEntry } from '../../core/host-draw.js';

const RUNTIME = resolve(__dirname, '../../core/host-runtime.ts');
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const SOURCE = `"use typeshade";
declare const data: storage<array<f32>>;
declare const k: uniform<f32>;
export function fill(xs: array<f32>, v: f32) {
  for (let i: u32 = 0; i < xs.length; i++) {
    xs[i] = v * f32(i);
  }
}
@fragment export function show(p: builtin<"position">): vec4 {
  return vec4(data[u32(p.x)] * k, 0., 0., 1.);
}
@fragment export function derivative(p: builtin<"position">): vec4 { return vec4(dpdx(p.x)); }
@fragment export function faint(p: builtin<"position">): vec4 { return vec4(1., 0., 0., 0.25); }
declare const tex: texture_2d<f32>;
declare const smp: sampler;
@fragment export function look(p: builtin<"position">): vec4 { return textureSample(tex, smp, p.xy); }
`;

async function load(): Promise<Record<string, unknown>> {
  const f = hostFace(SOURCE, { fileName: '/app/m.shade.ts', runtime: RUNTIME });
  expect(f.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-draw-invariants-'));
  dirs.push(dir);
  const file = join(dir, 'm.shade.mjs');
  writeFileSync(file, f.code!);
  return (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Record<string, unknown>;
}

class FakeImageData {
  readonly data: Uint8ClampedArray;
  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.data = new Uint8ClampedArray(4 * width * height);
  }
}

class FakeCanvas {
  pixels: Uint8ClampedArray | undefined;
  kinds: string[] = [];
  constructor(
    public width: number,
    public height: number,
  ) {}
  getContext(kind: string): unknown {
    this.kinds.push(kind);
    if (kind !== '2d') return null;
    return {
      createImageData: (w: number, h: number) => new FakeImageData(w, h),
      putImageData: (img: FakeImageData) => {
        this.pixels = img.data;
      },
    };
  }
}

const g = globalThis as Record<string, unknown>;
const GLOBALS = ['OffscreenCanvas', 'HTMLCanvasElement', 'ImageData'];
const saved: Record<string, unknown> = {};
beforeEach(() => {
  for (const k of GLOBALS) saved[k] = g[k];
  g['OffscreenCanvas'] = FakeCanvas;
  g['ImageData'] = FakeImageData;
});
afterEach(() => {
  for (const k of GLOBALS)
    if (saved[k] === undefined) delete g[k];
    else g[k] = saved[k];
  configure({ prefer: ['webgpu', 'webgl2', 'cpu'] });
  vi.restoreAllMocks();
});

type Call = (...a: unknown[]) => Promise<void>;
const reds = (c: FakeCanvas): number[] => [...c.pixels!].filter((_, i) => i % 4 === 0);

describe('which canvas a draw takes', () => {
  it('takes an HTMLCanvasElement as well as an OffscreenCanvas', async () => {
    const m = await load();
    delete g['OffscreenCanvas'];
    g['HTMLCanvasElement'] = FakeCanvas;
    const c = new FakeCanvas(2, 1);
    await (m.show as Call)(c, { data: new Float32Array([0.5, 1]), k: 1 });
    expect(reds(c)).toEqual([128, 255]);
  });
});

describe('a draw is a call', () => {
  it('throws the failure of a recorded call before it draws, once, and then draws', async () => {
    const m = await load();
    configure({ prefer: ['webgpu'] });
    void (m.fill as Call)(array(new Float32Array(1)), 1);
    await new Promise((r) => setImmediate(r));
    await kernelQueue.idle();
    configure({ prefer: ['cpu'] });
    const c = new FakeCanvas(1, 1);
    const args = { data: new Float32Array([1]), k: 1 };
    await expect(Promise.resolve().then(() => (m.show as Call)(c, args))).rejects.toThrow(
      /fill\(\) was called at/,
    );
    expect(c.pixels).toBeUndefined();
    await (m.show as Call)(c, args);
    expect(reds(c)).toEqual([255]);
  });

  it('fixes the open element of a Buffer it takes as its scalar, and fixes none when it refuses', async () => {
    const m = await load();
    const show = m.show as Call;
    const open = array([0.25]);
    await expect(show(new FakeCanvas(1, 1), { data: open, k: 'not a number' })).rejects.toThrow(
      'binding "k"',
    );
    expect(residentState(open)!.fixed).toBeUndefined();
    await show(new FakeCanvas(1, 1), { data: open, k: 1 });
    expect(residentState(open)!.fixed?.kind).toBe('f32');
  });
});

describe('the tier of a canvas', () => {
  it('keeps the painter of an owner, makes another for another owner, and asks only the tiers the owner allows', async () => {
    const m = await load();
    const show = m.show as Call;
    const a = await createDevice({ prefer: ['cpu'] });
    const b = await createDevice({ prefer: ['cpu'] });
    try {
      const c = new FakeCanvas(1, 1);
      await show(c, { data: a.array(Float32Array.of(1)), k: 1 });
      await show(c, { data: a.array(Float32Array.of(1)), k: 1 });
      expect(c.kinds).toEqual(['2d']);
      await show(c, { data: b.array(Float32Array.of(1)), k: 1 });
      expect(c.kinds).toEqual(['2d', '2d']);
      await show(c, { data: array(Float32Array.of(1)), k: 1 });
      expect(c.kinds).toEqual(['2d', '2d', '2d']);
    } finally {
      await a.dispose();
      await b.dispose();
    }
  });

  it('asks a default-owner canvas for webgl2 before 2d, and says what stops each tier when none draws', async () => {
    const m = await load();
    const c = new FakeCanvas(1, 1);
    c.getContext = (kind: string) => (c.kinds.push(kind), null);
    await expect((m.show as Call)(c, { data: new Float32Array([1]), k: 1 })).rejects.toThrow(
      'show(): nothing can draw it into this canvas: there is no WebGPU; not supported yet on the WebGL2 tier (Rule 8.24): it reaches the storage binding "data", and the WebGL2 tier does not support a storage binding in a draw yet; no 2d context.',
    );
    expect(c.kinds).toEqual(['2d']);
    const bare: FragmentEntry = {
      name: 'fe',
      fn: 'fe',
      wgsl: '',
      params: [],
      out: null,
      bindings: [],
      noCpu: 'x',
    };
    await expect(callDraw({} as never, bare, 1, new FakeCanvas(1, 1), undefined)).rejects.toThrow(
      'fe(): nothing can draw it into this canvas: there is no WebGPU; not supported yet on the WebGL2 tier (Rule 8.24): unknown; not supported yet on the CPU tier (Rule 8.24): x.',
    );
  });

  it('refuses an entry the tier of the canvas cannot draw, and the draws after the refusal still run', async () => {
    const m = await load();
    const c = new FakeCanvas(1, 1);
    const args = { data: new Float32Array([1]), k: 1 };
    await (m.show as Call)(c, args);
    await expect((m.derivative as Call)(c)).rejects.toThrow(
      /^derivative\(\): this canvas draws on the CPU, and derivative is not supported yet on the .*CPU tier \(Rule 8.24\): it reaches dpdx\(\), which is not supported yet on the CPU tier \(Rule 8.24\)\.$/,
    );
    c.pixels = undefined;
    await (m.show as Call)(c, args);
    expect(reds(c)).toEqual([255]);
  });

  it('makes the program and the pipeline of an entry once for every canvas of the CPU device', async () => {
    const m = await load();
    const show = m.show as Call;
    const args = () => ({ data: new Float32Array([1]), k: 1 });
    await show(new FakeCanvas(1, 1), args());
    const proto = Object.getPrototypeOf(cpuDevice()) as Record<
      string,
      (...a: unknown[]) => unknown
    >;
    const made = ['createShaderModule', 'createRenderPipeline'].map((k) => vi.spyOn(proto, k));
    await show(new FakeCanvas(1, 1), args());
    expect(made.map((s) => s.mock.calls.length)).toEqual([0, 0]);
    expect(cpuRuntimeOf()).toBe(cpuRuntimeOf());
  });
});

describe('the frame of a draw is opaque', () => {
  it('writes the colour of the entry on the CPU tier and leaves the alpha of every pixel at 1', async () => {
    const m = await load();
    const c = new FakeCanvas(2, 1);
    await (m.faint as Call)(c);
    expect([...c.pixels!]).toEqual([255, 0, 0, 255, 255, 0, 0, 255]);
  });
});

describe('what a draw resolves with on the CPU tier', () => {
  const entry = (fn: string): FragmentEntry => ({
    name: fn,
    fn,
    wgsl: '',
    params: ['position'],
    out: null,
    bindings: [],
  });

  it('rejects when the code of the entry throws, and the next draw into the canvas still runs', async () => {
    const cpu = {
      F: {
        bad: () => {
          throw new Error('the entry threw');
        },
        good: () => [1, 0, 0, 1],
      },
      $: {},
    } as never;
    const c = new FakeCanvas(1, 1);
    const first = callDraw(cpu, entry('bad'), 1, c, undefined);
    const second = callDraw(cpu, entry('good'), 1, c, undefined);
    await expect(first).rejects.toThrow('the entry threw');
    await expect(second).resolves.toBeUndefined();
    expect(reds(c)).toEqual([255]);
  });

  it('reads the host copy of a Resident, and puts none on a device', async () => {
    const m = await load();
    const data = array(new Float32Array([0.5]));
    await (m.show as Call)(new FakeCanvas(1, 1), { data, k: 1 });
    expect(residentState(data)!.gpu).toBeUndefined();
  });
});

describe('the program runtime of a draw', () => {
  it('gives one sampler for each sampling and each runtime', () => {
    const rt = cpuRuntimeOf();
    const linear = samplerOn(rt, { filter: 'linear', address: 'clamp' });
    expect(samplerOn(rt, { filter: 'linear', address: 'clamp' })).toBe(linear);
    expect(samplerOn(rt, { filter: 'nearest', address: 'clamp' })).not.toBe(linear);
    expect(samplerOn(rt, { filter: 'linear', address: 'repeat' })).not.toBe(linear);
    const other = new RuntimeImpl(cpuDevice(), {}, true);
    expect(samplerOn(other, { filter: 'linear', address: 'clamp' })).not.toBe(linear);
  });
});

const storageEntry = (): FragmentEntry => ({
  name: 'fe',
  fn: 'fe',
  wgsl: '',
  params: ['position'],
  out: null,
  bindings: [
    {
      name: 'data',
      group: 0,
      binding: 0,
      space: 'storage',
      writes: false,
      layout: { k: 'a', n: null, st: 4, e: { k: 's', t: 'f32' } },
      s: 'array<f32>',
    },
  ],
  gl: {
    frag: '#version 300 es\nprecision highp float;\nout vec4 o;\nvoid main() { o = vec4(1.0); }\n',
    blocks: {},
    samplers: {},
  },
});

describe('a draw on the WebGL2 tier', () => {
  const find = async (name: string): Promise<FragmentEntry> => {
    const f = hostFace(SOURCE, { fileName: '/app/m.shade.ts', runtime: RUNTIME });
    const e = f.exports!.find((x) => x.name === name);
    if (e?.kind !== 'fragment') throw new Error(`${name} is ${e?.kind}`);
    return { ...e.entry, wgsl: '' };
  };

  it('asks for an opaque context, draws 3 vertices, samples linear and clamped by default, and frees the image', async () => {
    const entry = await find('look');
    const fake = fakeGl();
    const options: unknown[] = [];
    class GlCanvas {
      width = 2;
      height = 2;
      getContext(kind: string, o?: object): unknown {
        if (kind !== 'webgl2') return null;
        options.push(o);
        return fake.gl;
      }
    }
    g['OffscreenCanvas'] = GlCanvas;
    await callDraw({} as never, entry, 2, new GlCanvas(), { tex: new FakeImageData(1, 1) });
    expect(options).toEqual([
      { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false },
    ]);
    expect(fake.of('drawArraysInstanced')).toEqual(['drawArraysInstanced(TRIANGLES,0,3,1)']);
    const bound = (name: string) => fake.calls.find((c) => c.startsWith(`${name}(`))!;
    const sampler = /^bindSampler\(0,(\w+)\)$/u.exec(bound('bindSampler'))![1]!;
    const image = /^bindTexture\(TEXTURE_2D,(\w+)\)$/u.exec(
      fake.calls[fake.calls.findIndex((c) => c.startsWith('bindSampler(')) - 1]!,
    )![1]!;
    for (const wanted of [
      'TEXTURE_MIN_FILTER,LINEAR',
      'TEXTURE_MAG_FILTER,LINEAR',
      'TEXTURE_WRAP_S,CLAMP_TO_EDGE',
      'TEXTURE_WRAP_T,CLAMP_TO_EDGE',
    ])
      expect(fake.calls).toContain(`samplerParameteri(${sampler},${wanted})`);
    expect(fake.calls).toContain(`deleteTexture(${image})`);
  });

  it('keeps the tier a canvas has, for an owner that allows more', async () => {
    const fake = fakeGl();
    const kinds: string[] = [];
    class GlCanvas {
      width = 1;
      height = 1;
      getContext = (kind: string): unknown => {
        kinds.push(kind);
        return kind === 'webgl2' ? fake.gl : new FakeCanvas(1, 1).getContext('2d');
      };
    }
    g['OffscreenCanvas'] = GlCanvas;
    const entry = storageEntry();
    const cpu = { F: { fe: () => [1, 0, 0, 1] }, $: { bindings: {} } } as never;
    const d = await createDevice({ prefer: ['cpu'] });
    try {
      const canvas = new GlCanvas();
      await callDraw(cpu, entry, 2, canvas, { data: d.array(Float32Array.of(1)) });
      expect(kinds).toEqual(['2d']);
      await callDraw(cpu, entry, 2, canvas, { data: new Float32Array(1) });
      expect(kinds).toEqual(['2d', '2d']);
    } finally {
      await d.dispose();
    }
  });

  it('refuses a device that does not allow the tier the canvas draws on', async () => {
    const fake = fakeGl();
    class GlCanvas {
      width = 2;
      height = 2;
      getContext = (kind: string): unknown => (kind === 'webgl2' ? fake.gl : null);
    }
    g['OffscreenCanvas'] = GlCanvas;
    const entry = storageEntry();
    const canvas = new GlCanvas();
    await callDraw({} as never, entry, 2, canvas, { data: new Float32Array(1) });
    const d = await createDevice({ prefer: ['cpu'] });
    try {
      const data = d.array(Float32Array.of(1));
      await expect(callDraw({} as never, entry, 2, canvas, { data })).rejects.toThrow(
        /^fe\(\): this canvas draws on webgl2, which Device #\d+ does not allow\.$/u,
      );
    } finally {
      await d.dispose();
    }
  });
});
