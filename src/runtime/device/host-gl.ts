import { keptContext } from '../../core/gl-lost-context.js';
import { hostContexts } from '../../core/gl-default-state.js';
import type { CallRequest, GpuDevice } from '../../core/host-entry.js';
import { inBuild, type Tier } from '../../core/tiers.js';
import type { ProgramRuntime } from '../runtime.js';
import { webgl2Runtime, type FrameOptions } from './runtimes.js';

export type DeviceLost = Promise<{ readonly reason: string; readonly message: string }>;

export interface HostGl {
  readonly gl: WebGL2RenderingContext;
  readonly lost: DeviceLost;
  isLost(): boolean;
  refuse(at: string): void;
  stop(): void;
}

export function hostGl(gl: WebGL2RenderingContext): HostGl {
  hostContexts.add(gl);
  const target = (gl as { canvas?: unknown }).canvas as Partial<EventTarget> | null | undefined;
  let gone = false;
  const kept = keptContext(gl);
  let stop = (): void => undefined;
  let onLost = (): void => undefined;
  const isLost = (): boolean => {
    if (!gone && (gl.isContextLost?.() === true || !kept())) onLost();
    return gone;
  };
  const lost: DeviceLost = new Promise((resolve) => {
    onLost = () => {
      gone = true;
      resolve(Object.freeze({ reason: 'unknown', message: 'the WebGL2 context was lost' }));
    };
    target?.addEventListener?.('webglcontextlost', onLost);
    stop = () => target?.removeEventListener?.('webglcontextlost', onLost);
    isLost();
  });
  const refuse = (at: string): void => {
    if (isLost())
      throw new TypeError(
        `${at}: the WebGL2 context of this Device was lost, and a lost Device stays lost. Make a new Device with createDevice({ device }) on the restored context.`,
      );
  };
  return { gl, lost, isLost, refuse, stop: () => stop() };
}

export function lostOf(gpu: GpuDevice | null, host: HostGl | null): DeviceLost {
  if (host !== null) return host.lost;
  if (gpu === null) return new Promise(() => undefined);
  return gpu.lost.then((info) => {
    const i = (info ?? {}) as { reason?: unknown; message?: unknown };
    return Object.freeze({
      reason: typeof i.reason === 'string' ? i.reason : 'unknown',
      message: typeof i.message === 'string' ? i.message : 'the WebGPU device was lost',
    });
  });
}

export const HOST_GL_TIERS: readonly Tier[] = Object.freeze(inBuild(['webgl2', 'cpu']));

export async function checkHostGl(
  gl: WebGL2RenderingContext,
  request: CallRequest,
  frames: FrameOptions,
): Promise<() => ProgramRuntime> {
  if (Object.keys(request.limits).length > 0)
    throw new TypeError(
      'createDevice({ limits }): a WebGL2 context has no limits to request; omit limits, or pass a GPUDevice.',
    );
  if (request.features.length > 0)
    throw new TypeError(
      'createDevice({ features }): a WebGL2 context has no features to request; omit features, or pass a GPUDevice.',
    );
  if (gl.isContextLost?.() === true)
    throw new TypeError(
      'createDevice({ device }): the WebGL2 context is lost; pass a context that is live.',
    );
  return webgl2Runtime(gl, frames);
}
