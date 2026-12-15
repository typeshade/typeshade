import { retainAdapter } from '../../core/device-info.js';
import type { RhiDevice } from '../../rhi/rhi.js';
import { gpuOf, webgpuDevice } from '../../rhi/webgpu.js';
import { COMPRESSION_FEATURES } from '../../rhi/compressed/formats.js';
import { copyLimits } from '../limits.js';
import type { RuntimeOptions } from '../runtime.js';
import { namedAndDerived, requestLimits } from './device-limits.js';

export async function requestOwnDevice(
  options: RuntimeOptions,
  why: string[],
): Promise<{ device: RhiDevice; supported: Record<string, number> } | undefined> {
  const gpu = gpuOf();
  if (gpu === undefined) {
    why.push('webgpu: navigator.gpu is undefined');
    return undefined;
  }
  const adapter = await gpu.requestAdapter();
  if (adapter === null) {
    why.push('webgpu: WebGPU gave no adapter');
    return undefined;
  }
  const wanted = new Set((options.programs ?? []).flatMap((p) => p.features));
  const lacks = [...wanted].find((f) => !adapter.features.has(f));
  if (lacks !== undefined) {
    why.push(`webgpu: the adapter lacks the "${lacks}" feature a program needs`);
    return undefined;
  }
  const optional = (options.programs ?? [])
    .flatMap((p) => p.optionalFeatures ?? [])
    .filter((f) => adapter.features.has(f));
  const supported = copyLimits(adapter.limits);
  const named =
    options.limits === undefined ? undefined : requestLimits(options.limits, supported, why);
  if (named === 'refused') return undefined;
  const requiredLimits = namedAndDerived(options, supported, named);
  const compression = COMPRESSION_FEATURES.filter((name) => adapter.features.has(name));
  const device = await adapter.requestDevice({
    requiredFeatures: [...new Set([...wanted, ...optional, ...compression])],
    ...(Object.keys(requiredLimits).length > 0 ? { requiredLimits } : {}),
  });
  retainAdapter(device, adapter);
  return { device: webgpuDevice(device), supported };
}
