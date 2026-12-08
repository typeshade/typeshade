import { CpuTexture, isCpuTexture } from './cpu-texture.js';

/** A texture argument as the CPU tier's memory: a `CpuTexture` as it is, an `ImageData` copied;
 *  undefined for one the CPU tier cannot read (a WebGPU texture, a canvas, a bitmap). */
export function cpuTextureOf(v: unknown): CpuTexture | undefined {
  if (isCpuTexture(v)) return v;
  return cpuReads(v) ? CpuTexture.fromImageData(v as ImageData) : undefined;
}

/** Whether the CPU tier reads a texture argument: a `CpuTexture`, or an `ImageData`, which
 *  `cpuTextureOf` copies. Nothing is copied here. */
export function cpuReads(v: unknown): boolean {
  if (isCpuTexture(v)) return true;
  const g = globalThis as { ImageData?: abstract new (...a: never[]) => unknown };
  return g.ImageData !== undefined && v instanceof g.ImageData;
}
