import type { CpuValue } from './cpu-runtime.js';
import { copy } from './host-entry/cpu-values.js';

export interface WorkgroupVar {
  readonly name: string;
  readonly size: number;
  readonly override?: string;
}

export interface SpecializedEntry {
  readonly name: string;
  readonly overrides?: readonly { readonly name: string; readonly type: string }[];
  readonly overrideValues?: Readonly<Record<string, number>>;
  readonly workgroupVars?: readonly WorkgroupVar[];
  readonly workgroupZero: Readonly<Record<string, CpuValue>>;
}

type Zeros = SpecializedEntry['workgroupZero'];

const defaultElements = (zeros: Zeros, name: string): readonly CpuValue[] =>
  zeros[name] as readonly CpuValue[];

function lengthOf(e: SpecializedEntry, name: string, override: string): number {
  const n = e.overrideValues?.[override] ?? defaultElements(e.workgroupZero, name).length;
  if (!Number.isInteger(n) || n < 1)
    throw new TypeError(
      `${e.name}(): workgroup-array override "${override}" must be a positive integer; got ${n}.`,
    );
  return n;
}

export const resizesWorkgroupMemory = (e: SpecializedEntry): boolean =>
  (e.workgroupVars ?? []).some((v) => {
    const n = v.override === undefined ? undefined : e.overrideValues?.[v.override];
    return n !== undefined && n !== defaultElements(e.workgroupZero, v.name).length;
  });

export function workgroupBytes(e: SpecializedEntry): number {
  let total = 0;
  for (const v of e.workgroupVars ?? []) {
    const bytes =
      v.override === undefined
        ? v.size
        : (v.size / defaultElements(e.workgroupZero, v.name).length) *
          lengthOf(e, v.name, v.override);
    total += Math.ceil(bytes / 16) * 16;
  }
  return total;
}

export function checkWorkgroupMemory(
  e: SpecializedEntry,
  limits: Readonly<Record<string, number>> = {},
): void {
  const bytes = workgroupBytes(e),
    most = limits['maxComputeWorkgroupStorageSize'] ?? 16384;
  if (bytes > most)
    throw new TypeError(
      `${e.name}(): workgroup storage needs ${bytes} bytes; this device allows ${most}.`,
    );
}

export function cpuOverrideValues(
  overrides: SpecializedEntry['overrides'],
  given: Readonly<Record<string, number>>,
): Record<string, number | boolean> {
  const values: Record<string, number | boolean> = { ...given };
  for (const o of overrides ?? [])
    if (o.type === 'bool' && Object.hasOwn(values, o.name)) values[o.name] = values[o.name] !== 0;
  return values;
}

export function specializedZeros(e: SpecializedEntry): Zeros {
  const zero = { ...e.workgroupZero };
  for (const w of e.workgroupVars ?? [])
    if (w.override !== undefined)
      zero[w.name] = Array.from({ length: lengthOf(e, w.name, w.override) }, () =>
        copy(defaultElements(e.workgroupZero, w.name)[0]!),
      ) as CpuValue;
  return zero;
}
