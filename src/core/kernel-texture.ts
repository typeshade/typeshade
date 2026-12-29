import { DEVICE_VIEW } from './host-entry/device-view.js';
import { textureOwners } from './owner.js';
import {
  CPU_MEMORY,
  CpuTexture,
  hasCpuMemory,
  isCpuTexture,
  type CpuImageData,
} from './cpu-texture.js';

export function cpuTextureOf(v: unknown): CpuTexture | undefined {
  if (isCpuTexture(v)) return v;
  return cpuReads(v) ? CpuTexture.fromImageData(v as CpuImageData) : undefined;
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

const isFlatParam = (spelled: unknown): boolean => !String(spelled).startsWith('texture_3d');

export function refusedTexture(
  name: string,
  params: readonly { readonly k: string; readonly name: string; readonly s?: string }[],
  args: readonly unknown[],
): TypeError | undefined {
  const made = (v: unknown): v is { destroyed?: unknown } =>
    typeof v === 'object' && v !== null && (hasCpuMemory(v) || DEVICE_VIEW in v);
  const of = (i: number): string => `${name}(): parameter "${params[i]!.name}" is a texture`;
  for (const [i, p] of params.entries()) {
    const v = args[i];
    if (p.k !== 'texture' || !made(v)) continue;
    if (v.destroyed === true)
      return new TypeError(`${of(i)} that was destroyed; make a new one with device.texture().`);
    if (isFlatParam(p.s) && (v as { viewDimension?: unknown }).viewDimension === '3d')
      return new TypeError(
        `${of(i)}, and a 3D one is not supported yet: a kernel function binds a 2D texture (Rule 8.23).`,
      );
    if (textureOwners.get(v)?.gl?.() === null)
      return new TypeError(
        `${of(i)} of a Device whose WebGL2 context was lost; make a new Device with createDevice({ device }) on the restored context.`,
      );
  }
  return undefined;
}

export { oneMip } from './one-mip.js';
