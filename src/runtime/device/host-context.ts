import { hostContexts } from '../../core/gl-default-state.js';
import { keptContext } from '../../core/gl-lost-context.js';
import type { DeviceLost, HostGl } from './host-gl.js';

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
