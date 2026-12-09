import type { ResidentArrayState, ZeroedElement } from '../../core/resident.js';

export type PooledElement = ZeroedElement | 'f64';

export interface Slot {
  readonly state: ResidentArrayState;
  readonly key: string | undefined;
  readonly element: PooledElement | undefined;
  readonly length: number;
  readonly bytes: number;
}

export function elementOf(v: unknown): PooledElement | undefined {
  if (v instanceof Float32Array) return 'f32';
  if (v instanceof Int32Array) return 'i32';
  if (v instanceof Uint32Array) return 'u32';
  if (v instanceof Float64Array) return 'f64';
  return undefined;
}

export const BYTES: Record<PooledElement, number> = { f32: 4, i32: 4, u32: 4, f64: 8 };
