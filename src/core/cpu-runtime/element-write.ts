import type { ShaderType } from '../ir/index.js';
import type { CpuValue } from './values.js';

export function isList(v: unknown): v is ArrayLike<unknown> {
  return (
    typeof v === 'object' && v !== null && typeof (v as { length?: unknown }).length === 'number'
  );
}

export function typeExtent(t: ShaderType): number | undefined {
  if (t.kind === 'vec' || t.kind === 'vec64') return t.n;
  return t.kind === 'array' && t.sizeOverride === undefined ? t.size : undefined;
}

export function hasSlot(list: unknown, i: number, extent?: number): list is CpuValue[] {
  if (!isList(list) || !Number.isInteger(i)) return false;
  return i >= 0 && i < list.length && (extent === undefined || i < extent);
}

export function elementAt(
  list: CpuValue[],
  i: number,
  extent: number | undefined,
  zero: () => CpuValue,
): CpuValue {
  return hasSlot(list, i, extent) ? list[i]! : outsideElement(list, extent, zero);
}

export function outsideElement(
  list: CpuValue[],
  extent: number | undefined,
  zero: () => CpuValue,
): CpuValue {
  if (!isList(list)) return (list as CpuValue[])[0]!;
  const length = Math.min(list.length, extent ?? list.length);
  return length > 0 ? list[length - 1]! : zero();
}
