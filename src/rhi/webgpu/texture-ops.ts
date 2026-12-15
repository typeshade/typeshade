import type {
  RhiSampler,
  RhiSamplerDesc,
  RhiTexture,
  RhiTextureDesc,
  RhiTextureTarget,
  RhiTextureUsage,
  RhiTextureView,
  RhiTextureViewDesc,
  RhiTextureWrite,
} from '../rhi.js';
import type { Device, Texture } from './types.js';
import { checkLayer, checkMipLevel, checkRegion, checkRows, levelSize } from '../texture-region.js';
import { texelBytesOf } from './texel-bytes.js';
import { checkBlockWrite, checkCompressedDesc } from '../compressed/blocks.js';
import { compressedFormatOf } from '../compressed/formats.js';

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

const levelsOf = (texture: RhiTexture): number => native<Texture>(texture).mipLevelCount ?? 1;
const layersOf = (texture: RhiTexture): number => native<Texture>(texture).depthOrArrayLayers ?? 1;

function checkMipLevelCount(desc: RhiTextureDesc, count: number): void {
  const [width, height, depth = 1] = desc.size;
  const most = Math.max(1, Math.floor(Math.log2(Math.max(width, height))) + 1);
  if (!Number.isInteger(count) || count < 1 || count > most)
    throw new TypeError(
      `A texture of ${width}x${height} has 1 to ${most} mip levels, got ${count}.`,
    );
  if (count === 1) return;
  if (desc.dimension === '3d' || depth > 1)
    throw new TypeError(
      'A 3D or layered texture with more than one mip level is not supported yet.',
    );
  if ((desc.sampleCount ?? 1) > 1)
    throw new TypeError('A multisampled texture has one mip level, got ' + count + '.');
}

export function createTexture(device: Device, desc: RhiTextureDesc): RhiTexture {
  const compressed = compressedFormatOf(desc.format);
  if (compressed !== undefined) checkCompressedDesc(compressed, desc);
  if (desc.mipLevelCount !== undefined) checkMipLevelCount(desc, desc.mipLevelCount);
  return handle(
    device.createTexture({
      size: desc.size,
      format: desc.format,
      ...(desc.dimension !== undefined ? { dimension: desc.dimension } : {}),
      ...(desc.sampleCount !== undefined ? { sampleCount: desc.sampleCount } : {}),
      ...(desc.mipLevelCount !== undefined ? { mipLevelCount: desc.mipLevelCount } : {}),
      usage: desc.usage.reduce((bits, n) => bits | TEXTURE_USAGE[n], 0),
    }),
  );
}

const textureCopyOrigin = (
  [x, y]: readonly [number, number],
  layer: number,
): { origin?: readonly number[] } => (x > 0 || y > 0 || layer > 0 ? { origin: [x, y, layer] } : {});

export function writeTexture(
  device: Device,
  texture: RhiTexture,
  data: ArrayBufferView,
  region: RhiTextureWrite,
): void {
  const { bytesPerRow, width, height, mipLevel = 0, layer = 0, origin = [0, 0] } = region;
  checkMipLevel(levelsOf(texture), mipLevel, 'writeTexture');
  checkLayer(layersOf(texture), layer, 'writeTexture');
  checkRegion(texture, mipLevel, origin, width, height, 'writeTexture');
  const usage = native<Texture>(texture).usage;
  if (usage !== undefined && (usage & TEXTURE_USAGE['copy-dst']) === 0)
    throw new TypeError(
      "write(): the host's texture has no COPY_DST usage. Add GPUTextureUsage.COPY_DST where the host makes it.",
    );
  const compressed = compressedFormatOf(texture.format);
  const blocks =
    compressed === undefined
      ? undefined
      : checkBlockWrite(compressed, texture, region, data.byteLength);
  const texel = texelBytesOf(texture.format);
  if (texel !== undefined)
    checkRows(texel, bytesPerRow, width, height, data.byteLength, 'writeTexture');
  device.queue.writeTexture(
    {
      texture: native(texture),
      ...(mipLevel > 0 ? { mipLevel } : {}),
      ...textureCopyOrigin(origin, layer),
    },
    data,
    blocks === undefined ? { bytesPerRow } : { bytesPerRow, rowsPerImage: blocks.rowsPerImage },
    blocks === undefined ? [width, height, 1] : [blocks.width, blocks.height, 1],
  );
}

export async function readTexture(
  device: Device,
  texture: RhiTexture,
  bytesPerTexel: number,
  target: RhiTextureTarget = {},
): Promise<Uint8Array> {
  const { mipLevel = 0, layer = 0 } = target;
  checkMipLevel(levelsOf(texture), mipLevel, 'readTexture');
  checkLayer(layersOf(texture), layer, 'readTexture');
  const { format } = texture;
  const width = levelSize(texture.width, mipLevel);
  const height = levelSize(texture.height, mipLevel);
  const row = width * bytesPerTexel;
  // Why: WebGPU copies rows to a multiple of 256 bytes.
  const stride = Math.ceil(row / 256) * 256;
  const staging = device.createBuffer({
    size: stride * height,
    usage: MAP_READ | COPY_DST,
  });
  const encoder = device.createCommandEncoder();
  encoder.copyTextureToBuffer(
    {
      texture: native(texture),
      ...(mipLevel > 0 ? { mipLevel } : {}),
      ...textureCopyOrigin([0, 0], layer),
      ...(format === 'depth32float' ? { aspect: 'depth-only' } : {}),
    },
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

export function createView(texture: RhiTexture, desc?: RhiTextureViewDesc): RhiTextureView {
  if (desc === undefined || (desc.baseMipLevel === undefined && desc.mipLevelCount === undefined))
    return handle(native<Texture>(texture).createView());
  const count = levelsOf(texture);
  const base = desc.baseMipLevel ?? 0;
  const levels = desc.mipLevelCount ?? count - base;
  if (
    !Number.isInteger(base) ||
    !Number.isInteger(levels) ||
    base < 0 ||
    levels < 1 ||
    base + levels > count
  )
    throw new TypeError(
      `The view of mip levels ${base} to ${base + levels - 1} is not in this texture, which has ${count} mip ${count === 1 ? 'level' : 'levels'}.`,
    );
  return handle(native<Texture>(texture).createView({ baseMipLevel: base, mipLevelCount: levels }));
}

export function createSampler(device: Device, desc: RhiSamplerDesc): RhiSampler {
  const min = desc.lodMinClamp ?? 0;
  const max = desc.lodMaxClamp ?? 32;
  if (!(min >= 0) || !(max >= 0) || min > max)
    throw new TypeError(`createSampler: the lod clamps ${min}..${max} are not a range from 0.`);
  return handle(device.createSampler({ ...desc }));
}
