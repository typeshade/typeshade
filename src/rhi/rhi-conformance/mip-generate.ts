import { downsample, type MipRule } from '../../core/mip-filter.js';
import type { RhiDevice } from '../rhi.js';
import { recordMipmaps } from '../mipmaps/generate.js';

export interface MipGenerateSpec {
  readonly format: string;
  readonly size: readonly [number, number];
  readonly levels: number;
  readonly channels: number;
  readonly rule: MipRule;
  readonly texels: (n: number) => number[];
  readonly pack: (texels: ArrayLike<number>) => number[];
}

export const bytesOf = (texels: ArrayLike<number>): number[] => Array.from(texels);

export const floatBytes = (texels: ArrayLike<number>): number[] =>
  Array.from(new Uint8Array(Float32Array.from(texels as number[]).buffer));

export const lcg = (count: number, modulo: number, seed = 7): number[] => {
  let s = seed;
  return Array.from(
    { length: count },
    () => ((s = (s * 1103515245 + 12345) & 0x7fffffff), s % modulo),
  );
};

export async function generatedLevels(
  device: RhiDevice,
  spec: MipGenerateSpec,
): Promise<{ got: number[]; want: number[] }> {
  const [width, height] = spec.size;
  const texelBytes = spec.pack(new Array<number>(spec.channels).fill(0)).length;
  const tex = device.createTexture({
    size: [width, height, 1],
    format: spec.format,
    usage: ['render', 'sampled', 'copy-src', 'copy-dst'],
    mipLevelCount: spec.levels,
  });
  const base = spec.texels(width * height * spec.channels);
  const packed = spec.pack(base);
  device.writeTexture(tex, new Uint8Array(packed), {
    bytesPerRow: width * texelBytes,
    width,
    height,
  });
  const encoder = device.createCommandEncoder();
  recordMipmaps(device, encoder, tex);
  await device.submit([encoder]);
  const got: number[] = [];
  const want: number[] = [...packed];
  let src: ArrayLike<number> = base;
  let [w, h] = [width, height];
  for (let level = 0; level < spec.levels; level++) {
    if (level > 0) {
      const next = downsample(src, w, h, spec.channels, spec.rule);
      want.push(...spec.pack(next.texels));
      [src, w, h] = [next.texels, next.width, next.height];
    }
    got.push(...(await device.readTexture(tex, texelBytes, { mipLevel: level })));
  }
  device.destroyTexture(tex);
  return { got, want };
}
