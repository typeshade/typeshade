import { CPU_MEMORY, CpuTexture, hasCpuMemory, isCpuTexture } from './cpu-texture.js';

export function cpuTextureOf(v: unknown): CpuTexture | undefined {
  if (isCpuTexture(v)) return v;
  return cpuReads(v) ? CpuTexture.fromImageData(v as ImageData) : undefined;
}

export function cpuReads(v: unknown): boolean {
  if (isCpuTexture(v)) return true;
  const g = globalThis as { ImageData?: abstract new (...a: never[]) => unknown };
  return g.ImageData !== undefined && v instanceof g.ImageData;
}

export const isCpuMemory = (v: unknown): boolean => isCpuTexture(v) || hasCpuMemory(v);

export async function cpuMemories(
  params: readonly { readonly k: string; readonly name: string; readonly storage?: unknown }[],
  hosts: readonly unknown[],
): Promise<{ memory: Map<string, CpuTexture>; stored: (() => Promise<void>)[] }> {
  const memory = new Map<string, CpuTexture>();
  const stored: (() => Promise<void>)[] = [];
  for (const [i, p] of params.entries()) {
    if (p.k !== 'texture') continue;
    const host = hosts[i];
    if (!hasCpuMemory(host)) memory.set(p.name, cpuTextureOf(host)!);
    else {
      const held = await host[CPU_MEMORY]();
      memory.set(p.name, held.texture);
      if (p.storage !== undefined) stored.push(held.flush);
    }
  }
  return { memory, stored };
}
