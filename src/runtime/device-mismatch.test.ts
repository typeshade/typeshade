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
import { createRuntime } from './runtime.js';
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

const manifest = (source: string): Pack => {
  const r = compile(source);
  expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  return packModule(r.module, { console: false });
};

const labelOf = (device: object): string => (device as { label: string }).label;
const gpu = () => {
  const fake = fakeDevice();
  Object.assign(fake.device, { lost: new Promise(() => undefined) });
  return fake.device;
};

async function drawRows(rt: Awaited<ReturnType<typeof createRuntime>>, rows: unknown) {
  const pipeline = await rt.load(manifest(QUAD)).render({ targets: [{ format: 'rgba8unorm' }] });
  const target = rt.texture({ size: [2, 2], format: 'rgba8unorm' });
  const frame = rt.frame();
  frame.pass({ color: [target] }, (p) =>
    p.draw(pipeline, { tint: { c: [1, 0, 0, 1] }, rows }, { count: 3 }),
  );
  return frame.submit();
}

describe('a Buffer of a Device bound in a draw of a runtime on another GPU device (#1267)', () => {
  it('is refused at the binding, with the fact and the remedy', async () => {
    const device = await createDevice({ device: gpu() });
    const rt = await createRuntime({ device: gpu() });
    await expect(drawRows(rt, device.array(new Uint32Array(1)))).rejects.toThrow(
      new TypeError(
        `"fs" (typeshade-input.ts:10), binding "rows" (array<u32>) is a Buffer of ${labelOf(device)}, which is on another GPU device than this runtime. A Buffer lives on one device. Make the Device from this runtime with createDevice({ runtime }), or bind the Buffer in a frame of that Device (${labelOf(device)}.frame()).`,
      ),
    );
    await device.dispose();
  });

  it('is taken when the Device is made from the runtime', async () => {
    const rt = await createRuntime({ device: gpu() });
    const device = await createDevice({ runtime: rt });
    await drawRows(rt, device.array(new Uint32Array(1)));
    await device.dispose();
  });

  it('is taken in a frame of its own Device and for an array of no Device', async () => {
    const native = gpu();
    const device = await createDevice({ device: native });
    const rt = await createRuntime({ device: native });
    await drawRows(rt, device.array(new Uint32Array(1)));
    await drawRows(await createRuntime({ device: gpu() }), new Uint32Array(1));
    await device.dispose();
  });
});

describe('a Buffer of a Device bound in a dispatch of a runtime on another GPU device (#1267)', () => {
  it('is refused at the binding, with the fact and the remedy', async () => {
    const device = await createDevice({ device: gpu() });
    const rt = await createRuntime({ device: gpu() });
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
        `"scale" (typeshade-input.ts:4), binding "xs" (array<f32>) is a Buffer of ${labelOf(device)}, which is on another GPU device than this runtime. A Buffer lives on one device. Make the Device from this runtime with createDevice({ runtime }), or bind the Buffer in a frame of that Device (${labelOf(device)}.frame()).`,
      ),
    );
    await device.dispose();
  });
});

describe('a texture of one GPU device bound in a draw of a runtime on another (#1267)', () => {
  async function drawWith(rt: Awaited<ReturnType<typeof createRuntime>>, tex: unknown) {
    const pipeline = await rt.load(manifest(LOOK)).render({ targets: [{ format: 'rgba8unorm' }] });
    const target = rt.texture({ size: [2, 2], format: 'rgba8unorm' });
    const frame = rt.frame();
    frame.pass({ color: [target] }, (p) => p.draw(pipeline, { tex }, { count: 3 }));
    return frame.submit();
  }
  const refusal = () =>
    new TypeError(
      '"fs" (typeshade-input.ts:6), binding "tex" (texture_2d<f32>) is a Texture of another GPU device than this runtime. A Texture lives on one device. Make the texture with this runtime (texture()), or make a Device from this runtime with createDevice({ runtime }) and use its device.texture().',
    );

  it('refuses a texture of another runtime', async () => {
    const other = await createRuntime({ device: gpu() });
    const rt = await createRuntime({ device: gpu() });
    await expect(
      drawWith(rt, other.texture({ size: [2, 2], format: 'rgba8unorm' })),
    ).rejects.toThrow(refusal());
  });

  it('refuses a texture of another Device', async () => {
    const device = await createDevice({ device: gpu() });
    const rt = await createRuntime({ device: gpu() });
    await expect(
      drawWith(rt, device.texture({ size: [2, 2], format: 'rgba8unorm' })),
    ).rejects.toThrow(refusal());
    await device.dispose();
  });

  it('takes a texture of the Device made from the runtime', async () => {
    const rt = await createRuntime({ device: gpu() });
    const device = await createDevice({ runtime: rt });
    await drawWith(rt, device.texture({ size: [2, 2], format: 'rgba8unorm' }));
    await device.dispose();
  });
});

describe('a texture of a runtime given to an entry of the call layer on another GPU device (#1267)', () => {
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

  async function show(): Promise<(canvas: unknown, bindings: unknown) => Promise<void>> {
    const face = hostFace(SHOW, {
      fileName: '/app/show.shade.ts',
      runtime: resolve(__dirname, './host/runtime.ts'),
    });
    expect(face.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const dir = mkdtempSync(join(tmpdir(), 'typeshade-device-mismatch-'));
    dirs.push(dir);
    const file = join(dir, 'show.shade.mjs');
    writeFileSync(file, face.code!);
    const m = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as {
      show(c: unknown, b: unknown): Promise<void>;
    };
    return m.show;
  }

  class Canvas {
    width = 4;
    height = 1;
    getContext(): unknown {
      return { configure() {}, getCurrentTexture: () => ({ createView: () => ({}) }) };
    }
  }

  it('is refused at the binding, with the fact and the remedy', async () => {
    g['OffscreenCanvas'] = Canvas;
    configure({ runtime: { device: gpu() } });
    const rt = await createRuntime({ device: gpu() });
    const tex = rt.texture({ size: [2, 2], format: 'rgba8unorm' });
    await expect((await show())(new Canvas(), { tex })).rejects.toThrow(
      new TypeError(
        'show(): binding "tex" is a Texture of a runtime on another GPU device than this call. A Texture lives on one device. Make the texture with device.texture() on the Device of the call, or make that Device from the runtime with createDevice({ runtime }) and call inside device.use().',
      ),
    );
  });

  it('is taken when the call layer uses the device of the runtime', async () => {
    g['OffscreenCanvas'] = Canvas;
    const native = gpu();
    configure({ runtime: { device: native } });
    const rt = await createRuntime({ device: native });
    const tex = rt.texture({ size: [2, 2], format: 'rgba8unorm' });
    await (
      await show()
    )(new Canvas(), { tex });
  });
});
