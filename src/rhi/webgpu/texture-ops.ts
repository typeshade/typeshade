import type {
  RhiSampler,
  RhiSamplerDesc,
  RhiTexture,
  RhiTextureDesc,
  RhiTextureUsage,
  RhiTextureView,
} from '../rhi.js';
import type { Device, Texture } from './types.js';

const MAP_READ = 0x0001;
const COPY_DST = 0x0008;

const TEXTURE_USAGE: Readonly<Record<RhiTextureUsage, number>> = {
  'copy-src': 0x01,
  'copy-dst': 0x02,
  sampled: 0x04,
  storage: 0x08,
  render: 0x10,
};

const handle = <H>(native: object): H => native as unknown as H;
const native = <N>(h: object): N => h as unknown as N;

export function createTexture(device: Device, desc: RhiTextureDesc): RhiTexture {
  return handle(
    device.createTexture({
      size: desc.size,
      format: desc.format,
      ...(desc.dimension !== undefined ? { dimension: desc.dimension } : {}),
      ...(desc.sampleCount !== undefined ? { sampleCount: desc.sampleCount } : {}),
      usage: desc.usage.reduce((bits, n) => bits | TEXTURE_USAGE[n], 0),
    }),
  );
}

export function writeTexture(
  device: Device,
  texture: RhiTexture,
  data: ArrayBufferView,
  bytesPerRow: number,
  width: number,
  height: number,
): void {
  device.queue.writeTexture({ texture: native(texture) }, data, { bytesPerRow }, [
    width,
    height,
    1,
  ]);
}

export async function readTexture(
  device: Device,
  texture: RhiTexture,
  bytesPerTexel: number,
): Promise<Uint8Array> {
  const { width, height, format } = texture;
  const row = width * bytesPerTexel;
  // WebGPU copies rows to a multiple of 256 bytes.
  const stride = Math.ceil(row / 256) * 256;
  const staging = device.createBuffer({
    size: stride * height,
    usage: MAP_READ | COPY_DST,
  });
  const encoder = device.createCommandEncoder();
  encoder.copyTextureToBuffer(
    { texture: native(texture), ...(format === 'depth32float' ? { aspect: 'depth-only' } : {}) },
    { buffer: staging, bytesPerRow: stride },
    [width, height, 1],
  );
  device.queue.submit([encoder.finish()]);
  await staging.mapAsync(MAP_READ);
  const mapped = new Uint8Array(staging.getMappedRange());
  const out = new Uint8Array(row * height);
  for (let y = 0; y < height; y++) out.set(mapped.subarray(y * stride, y * stride + row), y * row);
  staging.unmap();
  staging.destroy();
  return out;
}

export function destroyTexture(texture: RhiTexture): void {
  native<Texture>(texture).destroy();
}

export function createView(texture: RhiTexture): RhiTextureView {
  return handle(native<Texture>(texture).createView());
}

export function createSampler(device: Device, desc: RhiSamplerDesc): RhiSampler {
  return handle(device.createSampler({ ...desc }));
}
