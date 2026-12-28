import type { runScope } from '../core/fuse-record.js';
import type { planWrite } from '../core/texture-write.js';
import type { Resident } from '../core/resident.js';
import type { checkMipmaps, recordMipmaps } from '../rhi/mipmaps/generate.js';
import type { RhiDevice, RhiTexture } from '../rhi/rhi.js';
import type { chunkedPlan } from './device/chunk-plan.js';
import type { BufferStore } from './device/buffer-store.js';
import type { boundBuffer, geometryBufferOfState } from './program/resident-binding.js';
import type { checkIndirectGeometry, drawRecord } from './indirect-geometry.js';

type PlannedWrite = ReturnType<typeof planWrite>;
type ShapeOfTexture = Parameters<typeof planWrite>[0];

export interface TextureWrite {
  readonly shape: ShapeOfTexture;
  readonly data: ArrayBufferView;
  readonly options: Parameters<typeof planWrite>[2];
  readonly device: RhiDevice;
  readonly texture: RhiTexture;
  fail(error: unknown): void;
}

export interface Parts {
  fuse?: { readonly run: typeof runScope; readonly chunked: typeof chunkedPlan };
  arrays?: (store: BufferStore, at: string, args: readonly unknown[]) => Resident<unknown>;
  buffers?: {
    readonly Store: typeof BufferStore;
    readonly bound: typeof boundBuffer;
    readonly geometry: typeof geometryBufferOfState;
  };
  mipmaps?: {
    now(device: RhiDevice, texture: () => RhiTexture, fail: (error: unknown) => void): void;
    readonly record: typeof recordMipmaps;
    readonly check: typeof checkMipmaps;
  };
  textureWrite?: {
    now(write: TextureWrite): void;
    queued(write: TextureWrite, plan?: PlannedWrite): void;
  };
  indirect?: { readonly check: typeof checkIndirectGeometry; readonly draw: typeof drawRecord };
}

const NAMES: Record<keyof Parts, string> = {
  fuse: 'fuse',
  arrays: 'array',
  buffers: 'array',
  mipmaps: 'generateMipmaps',
  textureWrite: 'write',
  indirect: 'indirect',
};

export const parts: Parts = {};

export function partFor<K extends keyof Parts>(key: K, call: string): NonNullable<Parts[K]> {
  const part = parts[key];
  if (part === undefined)
    throw new TypeError(
      `${call}: the build holds no code for this. Write the name "${NAMES[key]}" in a file that the page loads together with typeshade/runtime, so that the build includes it.`,
    );
  return part;
}
