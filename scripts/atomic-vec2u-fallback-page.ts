import { createDevice } from '../src/runtime/device.js';
import type { Pack } from '../src/core/manifest-types.js';

export interface FallbackRun {
  readonly tier: string;
  readonly native: boolean;
  readonly words: number[];
}

export async function runFallback(
  pack: Pack,
  invocations: number,
  elements: number,
): Promise<FallbackRun> {
  const device = await createDevice({ prefer: ['webgpu'], programs: [pack] });
  const gpu = device.native as GPUDevice;
  const native = gpu.features.has('atomic-vec2u-min-max' as GPUFeatureName);
  const make = (initial: number): GPUBuffer => {
    const buffer = gpu.createBuffer({
      size: elements * 8,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
    });
    gpu.queue.writeBuffer(buffer, 0, new Uint32Array(elements * 2).fill(initial));
    return buffer;
  };
  const most = make(0);
  const least = make(0xffffffff);
  const pipeline = await device.load(pack).compute('main');
  const frame = device.frame();
  frame.dispatch(pipeline, { most, least }, invocations / 64);
  await frame.submit();
  const read = async (buffer: GPUBuffer): Promise<number[]> => {
    const staging = gpu.createBuffer({
      size: elements * 8,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });
    const encoder = gpu.createCommandEncoder();
    encoder.copyBufferToBuffer(buffer, 0, staging, 0, elements * 8);
    gpu.queue.submit([encoder.finish()]);
    await staging.mapAsync(GPUMapMode.READ);
    const words = [...new Uint32Array(staging.getMappedRange().slice(0))];
    staging.unmap();
    return words;
  };
  const words = [...(await read(most)), ...(await read(least))];
  await device.dispose();
  return { tier: device.tier, native, words };
}

(globalThis as { runFallback?: typeof runFallback }).runFallback = runFallback;
