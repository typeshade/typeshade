// Verifies: Rule 12.5.

import { afterEach, describe, expect, it } from 'bun:test';
import { hostFace } from '../compiler/ts/host-face.js';
import { configure } from '../core/resident.js';
import { fakeGpu, loadEntries } from '../core/testing/entry-program-harness.js';
import { createDevice } from './device.js';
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

describe('a texture of a Device given to a compute entry of the call layer (#1267)', () => {
  const call = (m: Awaited<ReturnType<typeof loadEntries>>, photo: unknown) =>
    m.look({ photo, smp: {}, out: new Float32Array(4) }, 1);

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

describe('textures of two Devices given to a kernel function of the call layer (#1267)', () => {
  it('is refused', async () => {
    configure({ runtime: { device: fakeGpu().device }, prefer: ['webgpu'] });
    const home = await createDevice({ device: gpu() });
    const other = await createDevice({ device: gpu() });
    const src = home.texture({ size: [2, 2], format: 'rgba8unorm' });
    const dst = other.texture({ size: [2, 2], format: 'rgba8unorm', storage: true });
    const m = (await loadEntries(hostFace, false, INVERT)) as unknown as {
      invert(...a: unknown[]): Promise<void>;
    };
    const use = other.use();
    try {
      await expect(m.invert(src, dst, 2, 2)).rejects.toThrow(
        /^invert\(\): parameter "dst" belongs to Device #\d+, while parameter "src" belongs to Device #\d+\. A call takes resources from one owner\.$/,
      );
    } finally {
      use.dispose();
      await home.dispose();
      await other.dispose();
    }
  });
});
