import type { WebGL2RenderingContext } from './gl-types.js';

export function refuseLostContext(gl: WebGL2RenderingContext, who: string): void {
  if (gl.isContextLost?.() === true)
    throw new TypeError(
      `${who}: the WebGL2 context is lost. Call preventDefault() in a "webglcontextlost" listener of its canvas, and call again after "webglcontextrestored".`,
    );
}

export function onceContextLost(gl: object, run: () => void): void {
  const { canvas } = gl as { canvas?: Partial<EventTarget> | null };
  canvas?.addEventListener?.('webglcontextlost', run, { once: true, capture: true });
}
