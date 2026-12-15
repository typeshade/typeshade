import { downsample, type MipLevelTexels } from '../../core/mip-filter.js';
import { mipPlanOf, type MipPlan } from '../../core/mip-format.js';
import type { CpuTexture } from './canvas.js';

function elementsOf(t: CpuTexture, level: number): ArrayLike<number> {
  const start = t.levelOffsets[level]!;
  const end = t.levelOffsets[level + 1]!;
  if (t.kind.store === 'f32')
    return new Float32Array(t.bytes.buffer, t.bytes.byteOffset + start, (end - start) / 4);
  return t.bytes.subarray(start, end);
}

export function cpuMipmapPlan(t: CpuTexture): MipPlan {
  const plan = mipPlanOf(t.format);
  if (typeof plan === 'string') throw new TypeError(plan);
  if (t.kind.store !== 'unorm8' && t.kind.store !== 'f32')
    throw new TypeError(
      `generateMipmaps(): a ${t.format} texture is not supported yet on the CPU tier (Rule 11.7).`,
    );
  return plan;
}

export function cpuMipmaps(t: CpuTexture, plan: MipPlan): void {
  const channels = t.kind.channels.length;
  for (let level = 1; level < t.mipLevelCount; level++) {
    const next: MipLevelTexels = downsample(
      elementsOf(t, level - 1),
      t.levelWidth(level - 1),
      t.levelHeight(level - 1),
      channels,
      plan.rule,
    );
    (elementsOf(t, level) as unknown as { set(from: ArrayLike<number>): void }).set(next.texels);
  }
}
