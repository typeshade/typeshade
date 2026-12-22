// Verifies: Rule 12.5.

import { afterAll, afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { compile } from '../compiler/ts/compile.js';
import { hostFace } from '../compiler/ts/host-face.js';
import { packModule } from '../compiler/ts/pack.js';
import { configure } from '../core/resident.js';
import type { Pack } from '../core/manifest-types.js';
import { createDevice } from './device.js';
import type { Device } from './device/types.js';
import { fakeDevice } from './testing/fake-device.js';

const QUAD = `"use typeshade";
class Tint { c: vec4; }
declare const tint: uniform<Tint>;
declare const rows: storage<array<u32>>;
@vertex export function vs(i: builtin<"vertex_index">): builtin<"position"> {
  const x = f32(i % 2) * 4. - 1.;
  const y = f32(i / 2) * 4. - 1.;
  return vec4(x + f32(rows[0]) * 0., y, 0., 1.);
}
@fragment export function fs(): vec4 { return tint.c; }
`;

const SHOW = `"use typeshade";
declare const tex: texture_2d<f32>;
@fragment export function show(p: builtin<"position">): vec4 {
  return textureLoad(tex, vec2u(0, 0), 0);
}
`;

const LOOK = `"use typeshade";
declare const tex: texture_2d<f32>;
@vertex export function vs(i: builtin<"vertex_index">): builtin<"position"> {
  return vec4(f32(i % 2) * 4. - 1., f32(i / 2) * 4. - 1., 0., 1.);
}
@fragment export function fs(p: builtin<"position">): vec4 { return textureLoad(tex, vec2u(0, 0), 0); }
`;

const SCALE = `"use typeshade";
declare const xs: storage<array<f32>>;
declare const out: storage<array<f32>, "read_write">;
@compute([4, 1, 1]) export function scale(g: builtin<"global_invocation_id">) {
  out[g.x] = xs[g.x];
}
`;

const COPY = `"use typeshade";
declare const tex: texture_2d<f32>;
declare const out: storage<array<vec4>, "read_write">;
@compute([1, 1, 1]) export function copy(g: builtin<"global_invocation_id">) {
  out[g.x] = textureLoad(tex, vec2u(0, 0), 0);
}
`;

const manifest = (source: string): Pack => {
  const r = compile(source);
  expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  return packModule(r.module, { console: false });
};

const labelOf = (device: object): string => (device as { label: string }).label;
const fakeGpu = () => {
  const fake = fakeDevice();
  Object.assign(fake.device, { lost: new Promise(() => undefined) });
  return fake;
};
const gpu = () => fakeGpu().device;

async function drawRows(rt: Device, rows: unknown) {
  const pipeline = await rt.load(manifest(QUAD)).render({ targets: [{ format: 'rgba8unorm' }] });
  const target = rt.texture({ size: [2, 2], format: 'rgba8unorm' });
  const frame = rt.frame();
  frame.pass({ color: [target] }, (p) =>
    p.draw(pipeline, { tint: { c: [1, 0, 0, 1] }, rows }, { count: 3 }),
  );
  return frame.submit();
}

describe('a Buffer of a Device bound in a draw of a Device on another GPU device (#1267)', () => {
  it('is refused at the binding, with the fact and the remedy', async () => {
    const device = await createDevice({ device: gpu() });
    const rt = await createDevice({ device: gpu() });
    await expect(drawRows(rt, device.array(new Uint32Array(1)))).rejects.toThrow(
      new TypeError(
        `"fs" (typeshade-input.ts:10), binding "rows" (array<u32>) is a Buffer of ${labelOf(device)}, which is on another GPU device than this frame. A Buffer lives on one device. Bind the Buffer in a frame of the Device that made it (${labelOf(device)}.frame()), or make the Buffer with array() on the Device that records this frame.`,
      ),
    );
    await device.dispose();
  });

  it('is taken in a frame of its own Device and for an array of no Device', async () => {
    const native = gpu();
    const device = await createDevice({ device: native });
    const rt = await createDevice({ device: native });
    await drawRows(rt, device.array(new Uint32Array(1)));
    await drawRows(await createDevice({ device: gpu() }), new Uint32Array(1));
    await device.dispose();
  });
});

describe('a Buffer of a Device bound in a dispatch of a Device on another GPU device (#1267)', () => {
  it('is refused at the binding, with the fact and the remedy', async () => {
    const device = await createDevice({ device: gpu() });
    const rt = await createDevice({ device: gpu() });
    const pipeline = await rt.load(manifest(SCALE)).compute();
    const frame = rt.frame();
    expect(() =>
      frame.dispatch(
        pipeline,
        { xs: device.array(new Float32Array(4)), out: new Float32Array(4) },
        1,
      ),
    ).toThrow(
      new TypeError(
        `"scale" (typeshade-input.ts:4), binding "xs" (array<f32>) is a Buffer of ${labelOf(device)}, which is on another GPU device than this frame. A Buffer lives on one device. Bind the Buffer in a frame of the Device that made it (${labelOf(device)}.frame()), or make the Buffer with array() on the Device that records this frame.`,
      ),
    );
    await device.dispose();
  });
});

describe('a texture of one GPU device bound in a draw of a Device on another (#1267)', () => {
  async function drawWith(rt: Device, tex: unknown) {
    const pipeline = await rt.load(manifest(LOOK)).render({ targets: [{ format: 'rgba8unorm' }] });
    const target = rt.texture({ size: [2, 2], format: 'rgba8unorm' });
    const frame = rt.frame();
    frame.pass({ color: [target] }, (p) => p.draw(pipeline, { tex }, { count: 3 }));
    return frame.submit();
  }
  const refusal = () =>
    new TypeError(
      '"fs" (typeshade-input.ts:6), binding "tex" (texture_2d<f32>) is a Texture of another GPU device than this frame. A Texture lives on one device. Make the texture with device.texture() on the Device that records the frame.',
    );

  it('refuses a texture of another Device made the same way', async () => {
    const other = await createDevice({ device: gpu() });
    const rt = await createDevice({ device: gpu() });
    await expect(
      drawWith(rt, other.texture({ size: [2, 2], format: 'rgba8unorm' })),
    ).rejects.toThrow(refusal());
  });

  it('refuses a texture of another Device', async () => {
    const device = await createDevice({ device: gpu() });
    const rt = await createDevice({ device: gpu() });
    await expect(
      drawWith(rt, device.texture({ size: [2, 2], format: 'rgba8unorm' })),
    ).rejects.toThrow(refusal());
    await device.dispose();
  });
});

describe('a texture of a Device given to an entry of the call layer while another GPU device is configured (#1267)', () => {
  const dirs: string[] = [];
  const g = globalThis as Record<string, unknown>;
  const saved: Record<string, unknown> = {};
  afterAll(() => {
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
  });
  beforeEach(() => {
    saved['OffscreenCanvas'] = g['OffscreenCanvas'];
  });
  afterEach(() => {
    if (saved['OffscreenCanvas'] === undefined) delete g['OffscreenCanvas'];
    else g['OffscreenCanvas'] = saved['OffscreenCanvas'];
    configure({ runtime: null });
    configure({ prefer: ['webgpu', 'webgl2', 'cpu'], fp64Flavor: 'auto' });
  });

  async function entry(source: string, name: string) {
    const face = hostFace(source, {
      fileName: '/app/show.shade.ts',
      runtime: resolve(__dirname, './host/runtime.ts'),
    });
    expect(face.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const dir = mkdtempSync(join(tmpdir(), 'typeshade-device-mismatch-'));
    dirs.push(dir);
    const file = join(dir, `${name}.shade.mjs`);
    writeFileSync(file, face.code!);
    const m = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Record<
      string,
      unknown
    >;
    return m[name];
  }

  const show = async () => (await entry(SHOW, 'show')) as (c: unknown, b: unknown) => Promise<void>;
  const copy = async () => (await entry(COPY, 'copy')) as (b: unknown, w: number) => Promise<void>;

  class Canvas {
    width = 4;
    height = 1;
    getContext(): unknown {
      return { configure() {}, getCurrentTexture: () => ({ createView: () => ({}) }) };
    }
  }

  it('runs on the Device of the texture, whatever device the call layer is configured to', async () => {
    g['OffscreenCanvas'] = Canvas;
    const configured = fakeGpu();
    const own = fakeGpu();
    configure({ runtime: { device: configured.device } });
    const device = await createDevice({ device: own.device });
    const tex = device.texture({ size: [2, 2], format: 'rgba8unorm' });
    await (
      await show()
    )(new Canvas(), { tex });
    expect(own.submitted.length).toBe(1);
    expect(configured.submitted.length).toBe(0);
    await (
      await copy()
    )({ tex, out: new Float32Array(4) }, 1);
    expect(own.submitted.length).toBe(2);
    expect(configured.submitted.length).toBe(0);
    await device.dispose();
  });

  it('is taken when the call layer uses the device of the Device', async () => {
    g['OffscreenCanvas'] = Canvas;
    const native = gpu();
    configure({ runtime: { device: native } });
    const rt = await createDevice({ device: native });
    const tex = rt.texture({ size: [2, 2], format: 'rgba8unorm' });
    await (
      await show()
    )(new Canvas(), { tex });
  });
});
