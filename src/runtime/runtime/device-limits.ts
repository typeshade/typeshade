import { copyLimits, deriveLimits, isMinimumLimit } from '../limits.js';
import type { RuntimeOptions } from '../runtime.js';

export function requestLimits(
  limits: Readonly<Record<string, number>>,
  supported: Readonly<Record<string, number>>,
  why: string[],
): Readonly<Record<string, number>> | 'refused' {
  if (Object.keys(supported).length === 0) return limits;
  for (const name of Object.keys(limits)) {
    if (!Object.hasOwn(supported, name))
      throw new TypeError(
        `createRuntime({ limits }): "${name}" is not a limit this adapter reports.`,
      );
    const asked = limits[name]!;
    const have = supported[name]!;
    if (isMinimumLimit(name) ? asked < have : asked > have) {
      why.push(
        `webgpu: the adapter supports ${name} ${isMinimumLimit(name) ? 'down to' : 'up to'} ${have}, and createRuntime({ limits }) asks for ${asked}`,
      );
      return 'refused';
    }
  }
  return limits;
}

export function namedAndDerived(
  options: RuntimeOptions<object>,
  supported: Readonly<Record<string, number>>,
  named: Readonly<Record<string, number>> | undefined,
): Record<string, number> {
  const merged: Record<string, number> = {};
  if (Object.keys(supported).length === 0) return merged;
  for (const [name, need] of Object.entries(
    deriveLimits(options.programs ?? [], options.emit !== undefined),
  )) {
    if (!Object.hasOwn(supported, name)) continue;
    merged[name] = Math.min(need, supported[name]!);
  }
  for (const [name, value] of Object.entries(named ?? {}))
    merged[name] = isMinimumLimit(name) ? value : Math.max(merged[name] ?? 0, value);
  for (const name of ['maxStorageBufferBindingSize', 'maxUniformBufferBindingSize']) {
    const size = named?.[name];
    if (size === undefined || !Object.hasOwn(supported, 'maxBufferSize')) continue;
    merged['maxBufferSize'] = Math.max(
      merged['maxBufferSize'] ?? 0,
      Math.min(size, supported['maxBufferSize']!),
    );
  }
  return merged;
}

export function checkDeviceLimits(
  limits: Readonly<Record<string, number>>,
  deviceLimits: object | undefined,
): void {
  const have = copyLimits(deviceLimits);
  if (Object.keys(have).length === 0) return;
  for (const name of Object.keys(limits)) {
    if (!Object.hasOwn(have, name))
      throw new TypeError(
        `createRuntime({ limits }): "${name}" is not a limit this device reports.`,
      );
    const asked = limits[name]!;
    const value = have[name]!;
    if (isMinimumLimit(name) ? asked < value : asked > value)
      throw new TypeError(
        `The device has ${name} ${value}; createRuntime({ limits }) asks for ${asked}. Request the limit in requestDevice({ requiredLimits }) for this device, or omit device so the runtime requests it.`,
      );
  }
}
