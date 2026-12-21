import { afterEach, describe, expect, it } from 'bun:test';
import { configure } from './resident.js';
import { array } from '../runtime.js';
import { fakeGpu, loadEntries } from './testing/entry-program-harness.js';
import { hostFace } from '../compiler/ts/host-face.js';

afterEach(() => {
  configure({ runtime: null });
  configure({});
});

const KERNEL = `"use typeshade";
export function scaled(out: array<f32>, x: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = x[i] * 2.;
  }
}
`;

const floats = (...xs: number[]) => Float32Array.of(...xs);
const fill5 = (storage: ArrayBuffer[]) => storage.forEach((b) => new Float32Array(b).fill(5));

async function onGpu() {
  const gpu = fakeGpu({ onDispatch: fill5 });
  configure({ runtime: { device: gpu.device }, prefer: ['webgpu'] });
  return { gpu, m: await loadEntries(hostFace) };
}

describe('the readback of a WebGPU entry call', () => {
  it('fills the caller value from the mapped range before the buffer is unmapped', async () => {
    const { gpu, m } = await onGpu();
    const [out, total] = [floats(0, 0, 0), floats(0)];
    await m.scale({ params: { k: 2 }, xs: floats(1, 2, 3), out, total }, 1);
    expect(out).toEqual(floats(5, 5, 5));
    expect(total).toEqual(floats(5));
    expect(gpu.mappedRanges).toHaveLength(2);
    for (const range of gpu.mappedRanges) expect(range.byteLength).toBe(0);
  });

  it('fills the host copy of a Resident from the mapped range before the buffer is unmapped', async () => {
    const { gpu, m } = await onGpu();
    const out = array(floats(1, 2, 3));
    await m.twin({ params: { k: 2 }, xs: floats(1, 2, 3), out }, 1);
    expect(await out.read()).toEqual(floats(5, 5, 5));
    expect(gpu.mappedRanges.length).toBeGreaterThan(0);
    for (const range of gpu.mappedRanges) expect(range.byteLength).toBe(0);
  });

  it('destroys the staging buffer of a Resident read once it has been read', async () => {
    const { gpu, m } = await onGpu();
    const out = array(floats(1, 2, 3));
    await m.twin({ params: { k: 2 }, xs: floats(1, 2, 3), out }, 1);
    await out.read();
    const staging = gpu.made.filter((b) => b.usage === 9);
    expect(staging.map((b) => b.destroys)).toEqual([1]);
  });

  it('fills the caller value of a kernel call from the mapped range before the buffer is unmapped', async () => {
    const gpu = fakeGpu({ onDispatch: fill5 });
    configure({ runtime: { device: gpu.device }, prefer: ['webgpu'] });
    const m = (await loadEntries(hostFace, false, KERNEL)) as unknown as {
      scaled(out: Float32Array, x: Float32Array): Promise<void>;
    };
    const out = floats(0, 0, 0, 0);
    await m.scaled(out, floats(1, 2, 3, 4));
    expect(out).toEqual(floats(5, 5, 5, 5));
    expect(gpu.mappedRanges.length).toBeGreaterThan(0);
    for (const range of gpu.mappedRanges) expect(range.byteLength).toBe(0);
  });
});
