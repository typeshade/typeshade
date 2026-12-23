import type { ComputeEntry, GpuBuffer } from '../host-entry.js';
import { describe } from './layout.js';

export interface IndirectArgument {
  readonly indirect: unknown;
  readonly offset: number;
}

export function workgroupsOf(
  e: ComputeEntry,
  w: unknown,
): [number, number, number] | IndirectArgument {
  if (
    typeof w === 'object' &&
    w !== null &&
    'indirect' in w &&
    Object.keys(w).every((k) => k === 'indirect' || k === 'offset')
  ) {
    const offset = (w as { offset?: unknown }).offset ?? 0;
    if (typeof offset !== 'number' || !Number.isInteger(offset) || offset < 0)
      throw new TypeError(
        `${e.name}(): "workgroups.offset" counts elements of the indirect array, so it is a whole number from 0; got ${describe(offset)}.`,
      );
    return { indirect: w.indirect, offset };
  }
  const xs = typeof w === 'number' ? [w] : Array.isArray(w) ? w : undefined;
  if (xs === undefined || xs.length < 1 || xs.length > 3)
    throw new TypeError(
      `${e.name}(): "workgroups" is a number, [x, y?, z?] of workgroups, or { indirect, offset? }; got ${describe(w)}.`,
    );
  const out: [number, number, number] = [1, 1, 1];
  xs.forEach((x, i) => {
    if (typeof x !== 'number' || !Number.isInteger(x) || x < 0)
      throw new TypeError(
        `${e.name}(): "workgroups" counts workgroups, so each is a whole number; got ${describe(x)}.`,
      );
    out[i] = x;
  });
  return out;
}

export interface GpuCounts {
  dispatches: number;
  submissions: number;
  readonly groupDispatches?: number[];
}

export function recordDispatches(counts: GpuCounts, group: number | undefined, n = 1): void {
  counts.dispatches += n;
  if (group !== undefined && counts.groupDispatches !== undefined)
    counts.groupDispatches[group] = (counts.groupDispatches[group] ?? 0) + n;
}

export type Workgroups =
  readonly [number, number, number] | { readonly buffer: GpuBuffer; readonly offset: number };
