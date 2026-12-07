import { cpuTextureCall } from '../cpu-texture.js';
import type { CpuValue } from '../cpu-runtime.js';
import type { Builtin } from '../cpu-runtime/values.js';
import type { StepCtx } from './interp/types.js';

export function gpuStubCall(
  name: string,
  args: readonly CpuValue[],
  stub: Builtin,
  ctx: StepCtx,
): CpuValue {
  const real = cpuTextureCall(name, args);
  if (real !== undefined) return real;
  if (!ctx.gpuStubs) {
    throw new Error(
      `typeshade/debug: '${name}' is GPU-only and not computable here; start the session with gpuStubs: true to accept placeholder values`,
    );
  }
  ctx.stubbed.add(name);
  ctx.stubHits++;
  return stub(...args);
}
