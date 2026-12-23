import type { CpuTexture } from './cpu-texture.js';

export const cpuTextures = new WeakSet<object>();

export const isCpuTexture = (v: unknown): v is CpuTexture => cpuTextures.has(v as object);
