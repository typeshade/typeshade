import type { runScope } from '../core/fuse-record.js';
import type { GpuDevice } from '../core/host-entry.js';
import type { CallOwner } from '../core/owner.js';
import type { planWrite } from '../core/texture-write.js';
import type { Resident } from '../core/resident.js';
import type { checkMipmaps, recordMipmaps } from '../rhi/mipmaps/generate.js';
import type { RhiDevice, RhiTexture } from '../rhi/rhi.js';
import type { chunkedPlan } from './device/chunk-plan.js';
import type { Slot } from './device/pooled.js';
import type { checkIndirectGeometry, drawRecord } from './indirect-geometry.js';

export interface ArrayStore {
  readonly gpu: GpuDevice | null;
  readonly owner: CallOwner;
  pooled(key: string): Slot | undefined;
  uploaded(bytes: number): void;
  reused(): void;
  keep(slot: Slot): void;
  handle(slot: Slot): Resident<unknown>;
}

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
  arrays?: (store: ArrayStore, at: string, args: readonly unknown[]) => Resident<unknown>;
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
  mipmaps: 'generateMipmaps',
  textureWrite: 'write',
  indirect: 'indirect',
};

export const parts: Parts = {};

export function partFor<K extends keyof Parts>(key: K, call: string): NonNullable<Parts[K]> {
  const part = parts[key];
  if (part === undefined)
    throw new TypeError(
      `${call}: the build holds no code for this. Write the name "${NAMES[key]}" in a file of the page, so that the build includes it.`,
    );
  return part;
}
