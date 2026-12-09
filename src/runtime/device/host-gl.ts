import type { CallRequest, GpuDevice } from '../../core/host-entry.js';
import type { Tier } from '../../core/tiers.js';
import type { Runtime } from '../runtime.js';
import { webgl2Runtime, type FrameOptions } from './runtimes.js';

export interface HostGl {
  readonly gl: WebGL2RenderingContext;
  readonly lost: Promise<{ readonly reason: string; readonly message: string }>;
  isLost(): boolean;
  stop(): void;
}

export function hostGl(gl: WebGL2RenderingContext): HostGl {
  const target = (gl as { canvas?: unknown }).canvas as Partial<EventTarget> | null | undefined;
  let stop = (): void => undefined;
  const lost = new Promise<{ readonly reason: string; readonly message: string }>((resolve) => {
    const onLost = (): void =>
      resolve(Object.freeze({ reason: 'unknown', message: 'the WebGL2 context was lost' }));
    target?.addEventListener?.('webglcontextlost', onLost);
    stop = () => target?.removeEventListener?.('webglcontextlost', onLost);
  });
  return { gl, lost, isLost: () => gl.isContextLost?.() === true, stop: () => stop() };
}

export type DeviceLost = Promise<{ readonly reason: string; readonly message: string }>;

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

export const HOST_GL_TIERS: readonly Tier[] = Object.freeze(['webgl2', 'cpu']);

export async function checkHostGl(
  gl: WebGL2RenderingContext,
  request: CallRequest,
  frames: FrameOptions,
): Promise<() => Runtime> {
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
