import { retainAdapter } from '../device-info.js';
import { copyLimits, isMinimumLimit } from '../device-limits.js';
import type { CallRequest, GpuDevice } from '../host-entry.js';

export const TIMESTAMP_QUERY = 'timestamp-query';
export const SUBGROUPS = 'subgroups';
export const COMPRESSION_FEATURES: readonly string[] = [
  'texture-compression-bc',
  'texture-compression-etc2',
  'texture-compression-astc',
];

const adapterLimits = new WeakMap<object, Readonly<Record<string, number>>>();

export function adapterLimitsOf(device: object): Readonly<Record<string, number>> {
  return adapterLimits.get(device) ?? Object.freeze({});
}

export interface OptionalFeatures {
  readonly optional?: readonly string[];
}

// Implements: Rule 10.2
export async function requestCallDevice(
  want: CallRequest & OptionalFeatures,
  who = 'configure',
): Promise<GpuDevice | null> {
  const gpu = (
    globalThis as {
      navigator?: {
        gpu?: {
          requestAdapter(): Promise<{
            readonly features?: { has(name: string): boolean };
            readonly limits?: Readonly<Record<string, unknown>>;
            requestDevice(d?: {
              requiredFeatures?: readonly string[];
              requiredLimits?: Readonly<Record<string, number>>;
            }): Promise<GpuDevice>;
          } | null>;
        };
      };
    }
  ).navigator?.gpu;
  if (gpu === undefined) return null;
  const adapter = await gpu.requestAdapter();
  if (adapter === null) return null;
  const supported = adapter.limits ?? {};
  const unreported = who === 'createDevice' && copyLimitsCount(supported) === 0;
  const named = unreported ? {} : want.limits;
  for (const [name, value] of Object.entries(named)) {
    const have = supported[name];
    if (typeof have !== 'number')
      throw new Error(`${who}({ limits }): "${name}" is not a limit this adapter reports.`);
    if (isMinimumLimit(name) ? value < have : value > have)
      throw new Error(
        `The adapter supports ${name} ${isMinimumLimit(name) ? 'down to' : 'up to'} ${have}; ${who}({ limits }) asks for ${value}.`,
      );
  }
  for (const name of want.features)
    if (adapter.features?.has(name) !== true)
      throw new Error(
        `The adapter lacks the "${name}" feature that ${who}({ features }) asks for.`,
      );
  const features = [...want.features];
  if (adapter.features?.has(TIMESTAMP_QUERY) === true && !features.includes(TIMESTAMP_QUERY))
    features.push(TIMESTAMP_QUERY);
  if (adapter.features?.has(SUBGROUPS) === true && !features.includes(SUBGROUPS))
    features.push(SUBGROUPS);
  for (const name of want.optional ?? [])
    if (adapter.features?.has(name) === true && !features.includes(name)) features.push(name);
  for (const name of COMPRESSION_FEATURES)
    if (adapter.features?.has(name) === true && !features.includes(name)) features.push(name);
  const descriptor: { requiredFeatures?: string[]; requiredLimits?: Record<string, number> } = {};
  if (features.length > 0) descriptor.requiredFeatures = features;
  const limits: Record<string, number> = {};
  for (const [name, need] of Object.entries(want.derived ?? {}))
    if (typeof supported[name] === 'number') limits[name] = Math.min(need, supported[name]);
  for (const [name, value] of Object.entries(named))
    limits[name] = isMinimumLimit(name) ? value : Math.max(limits[name] ?? 0, value);
  if (Object.keys(limits).length > 0) descriptor.requiredLimits = limits;
  const d = await adapter.requestDevice(
    Object.keys(descriptor).length > 0 ? descriptor : undefined,
  );
  retainAdapter(d, adapter);
  adapterLimits.set(d, copyLimits(supported));
  return d;
}

function copyLimitsCount(supported: object): number {
  return Object.keys(copyLimits(supported)).length;
}
