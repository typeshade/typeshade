import { DEVICE_VIEW } from './host-entry/device-view.js';
import { CPU_MEMORY, CpuTexture, hasCpuMemory, isCpuTexture } from './cpu-texture.js';

export function cpuTextureOf(v: unknown): CpuTexture | undefined {
  if (isCpuTexture(v)) return v;
  return cpuReads(v) ? CpuTexture.fromImageData(v as ImageData) : undefined;
}

export function cpuReads(v: unknown): boolean {
  if (isCpuMemory(v)) return true;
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

export function destroyedTexture(
  name: string,
  params: readonly { readonly k: string; readonly name: string }[],
  args: readonly unknown[],
): TypeError | undefined {
  const at = params.findIndex((p, i) => {
    const v = args[i] as { destroyed?: unknown } | null;
    return (
      p.k === 'texture' &&
      typeof v === 'object' &&
      v !== null &&
      v.destroyed === true &&
      (hasCpuMemory(v) || DEVICE_VIEW in v)
    );
  });
  return at < 0
    ? undefined
    : new TypeError(
        `${name}(): parameter "${params[at]!.name}" is a texture that was destroyed; make a new one with device.texture().`,
      );
}
