import { checkLimitValues, isMinimumLimit } from '../../core/device-limits.js';
import { reportOf, type CallRequest, type GpuDevice } from '../../core/host-entry.js';
import type { OptionalFeatures } from '../../core/host-entry/request-device.js';
import { derivedLimits, type FrameOptions } from './runtimes.js';
import type { DeviceOptions } from './types.js';

const BINDING_SIZE_LIMITS = ['maxStorageBufferBindingSize', 'maxUniformBufferBindingSize'];

export function requestFor(
  request: CallRequest,
  frames: FrameOptions,
): CallRequest & OptionalFeatures {
  const wanted = (frames.programs ?? []).flatMap((p) => p.features);
  const derived = derivedLimits(frames);
  for (const name of BINDING_SIZE_LIMITS) {
    const size = request.limits[name];
    if (size !== undefined)
      derived['maxBufferSize'] = Math.max(derived['maxBufferSize'] ?? 0, size);
  }
  return {
    ...request,
    features: Object.freeze([...new Set([...request.features, ...wanted])]),
    optional: Object.freeze([
      ...new Set((frames.programs ?? []).flatMap((p) => p.optionalFeatures ?? [])),
    ]),
    derived: Object.freeze(derived),
  };
}

export function instanceRequest(options: DeviceOptions): CallRequest {
  if (options.limits !== undefined) {
    if (
      typeof options.limits !== 'object' ||
      options.limits === null ||
      Array.isArray(options.limits)
    )
      throw new TypeError('createDevice({ limits }): limits takes an object of limit values.');
    checkLimitValues(options.limits, 'createDevice({ limits })');
  }
  if (
    options.features !== undefined &&
    (!Array.isArray(options.features) || options.features.some((f) => typeof f !== 'string'))
  )
    throw new TypeError('createDevice({ features }): features takes a list of feature names.');
  return {
    limits: Object.freeze({ ...options.limits }),
    features: Object.freeze([...new Set(options.features ?? [])]),
  };
}

export function checkCapabilities(device: GpuDevice, request: CallRequest): void {
  const have = reportOf(device).limits;
  const reported = Object.keys(have).length > 0;
  for (const [name, asked] of reported ? Object.entries(request.limits) : []) {
    const value = have[name];
    if (value === undefined)
      throw new TypeError(
        `createDevice({ limits }): "${name}" is not a limit this device reports.`,
      );
    if (isMinimumLimit(name) ? asked < value : asked > value)
      throw new TypeError(
        `The device has ${name} ${value}; createDevice({ limits }) asks for ${asked}. Enable the limit when requesting this device, or omit device and runtime.`,
      );
  }
  for (const name of request.features)
    if (device.features?.has(name) !== true)
      throw new TypeError(
        `createDevice({ features }): the supplied device has not enabled "${name}". Enable it when requesting this device, or omit device and runtime.`,
      );
}
