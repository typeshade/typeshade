import { adapterLimitsOf } from '../../core/host-entry/request-device.js';
import { webgpuDevice } from '../../rhi/webgpu.js';
import { deriveLimits } from '../limits.js';
import { RuntimeImpl, type ProgramRuntime, type ProgramRuntimeOptions } from '../runtime.js';
import type { Pack } from '../../core/manifest-types.js';
import type { DeviceOptions } from './types.js';

export type FrameOptions = ProgramRuntimeOptions & {
  readonly programs?: readonly Pack[] | undefined;
};

export function frameOptionsOf(options: DeviceOptions): FrameOptions {
  const { programs, console, consoleBytes, emit } = options;
  if (
    programs !== undefined &&
    (!Array.isArray(programs) || programs.some((p) => typeof p !== 'object' || p === null))
  )
    throw new TypeError('createDevice({ programs }): programs takes a list of manifests.');
  if (console !== undefined && console !== 'print' && typeof console !== 'function')
    throw new TypeError("createDevice({ console }): console takes 'print' or a sink function.");
  if (consoleBytes !== undefined && (!Number.isSafeInteger(consoleBytes) || consoleBytes < 1))
    throw new TypeError(
      'createDevice({ consoleBytes }): consoleBytes takes a whole number of bytes, 1 or more.',
    );
  if (emit !== undefined && typeof emit !== 'function')
    throw new TypeError('createDevice({ emit }): emit takes the load-time emitter, repack.');
  return { programs, console, consoleBytes, emit } as FrameOptions;
}

export function derivedLimits(options: FrameOptions): Record<string, number> {
  return deriveLimits(options.programs ?? [], options.emit !== undefined);
}

export const webgpuRuntime =
  (gpu: object, options: FrameOptions, openedByDevice = false) =>
  (): ProgramRuntime =>
    new RuntimeImpl(webgpuDevice(gpu), options, false, adapterLimitsOf(gpu), openedByDevice);

export async function cpuRuntime(options: FrameOptions): Promise<() => ProgramRuntime> {
  const { cpuDevice } = await import('../../rhi/cpu.js');
  return () => new RuntimeImpl(cpuDevice(), options, true);
}

export async function webgl2Runtime(
  gl: WebGL2RenderingContext,
  options: FrameOptions,
): Promise<() => ProgramRuntime> {
  for (const name of ['console', 'consoleBytes', 'emit'] as const)
    if (options[name] !== undefined)
      throw new TypeError(
        `createDevice({ ${name} }): recording console calls is not supported yet on the WebGL2 tier of a Device (Rule 11.9); omit ${name}, or prefer a tier that records.`,
      );
  const { GlRuntimeImpl } = await import('../gl.js');
  return () => new GlRuntimeImpl(gl, false);
}
