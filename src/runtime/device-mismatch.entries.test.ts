// Verifies: Rule 12.5.

import { afterEach, describe, expect, it } from 'bun:test';
import { hostFace } from '../compiler/ts/host-face.js';
import { configure } from '../core/resident.js';
import { fakeGpu, loadEntries } from '../core/testing/entry-program-harness.js';
import { createDevice } from './device.js';
import { createRuntime } from './runtime.js';
import { fakeDevice } from './testing/fake-device.js';

afterEach(() => {
  configure({ runtime: null });
  configure({});
});

const gpu = () => {
  const fake = fakeDevice();
  Object.assign(fake.device, { lost: new Promise(() => undefined) });
  return fake.device;
};

const REFUSAL =
  'is a Texture of a runtime on another GPU device than this call. A Texture lives on one device. Make the texture with device.texture() on the Device of the call, or make that Device from the runtime with createDevice({ runtime }) and call inside device.use().';

describe('a texture of another GPU device given to a compute entry of the call layer (#1267)', () => {
  const call = (m: Awaited<ReturnType<typeof loadEntries>>, photo: unknown) =>
    m.look({ photo, smp: {}, out: new Float32Array(4) }, 1);

  it('is refused from a runtime', async () => {
    configure({ runtime: { device: fakeGpu().device }, prefer: ['webgpu'] });
    const rt = await createRuntime({ device: gpu() });
    const photo = rt.texture({ size: [2, 2], format: 'rgba8unorm' });
    await expect(call(await loadEntries(hostFace), photo)).rejects.toThrow(
      new TypeError(`look(): binding "photo" ${REFUSAL}`),
    );
  });

  it('is taken from a Device, which the call then runs on', async () => {
    configure({ runtime: { device: fakeGpu().device }, prefer: ['webgpu'] });
    const device = await createDevice({ device: gpu() });
    const photo = device.texture({ size: [2, 2], format: 'rgba8unorm' });
    await call(await loadEntries(hostFace), photo);
    await device.dispose();
  });
});

const INVERT = `"use typeshade";
export function invert(
  src: texture_2d<f32>,
  dst: texture_storage_2d<"rgba8unorm", "write">,
  w: u32,
  h: u32,
) {
  for (let i: u32 = 0; i < w * h; i++) {
    const c = textureLoad(src, vec2u(i % w, i / w), 0);
    textureStore(dst, vec2u(i % w, i / w), vec4(1.0 - c.rgb, c.a));
  }
}
`;

describe('a texture of another GPU device given to a kernel function of the call layer (#1267)', () => {
  it('is refused', async () => {
    configure({ runtime: { device: fakeGpu().device }, prefer: ['webgpu'] });
    const rt = await createRuntime({ device: gpu() });
    const src = rt.texture({ size: [2, 2], format: 'rgba8unorm' });
    const dst = rt.texture({ size: [2, 2], format: 'rgba8unorm', storage: true });
    const m = (await loadEntries(hostFace, false, INVERT)) as unknown as {
      invert(...a: unknown[]): Promise<void>;
    };
    await expect(m.invert(src, dst, 2, 2)).rejects.toThrow(
      new TypeError(`invert(): binding "src" ${REFUSAL}`),
    );
  });
});
