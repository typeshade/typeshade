import type { WebGL2RenderingContext } from './gl-types.js';

export const LOST = 'its WebGL2 context was lost';

export function refuseLostContext(
  gl: Pick<WebGL2RenderingContext, 'isContextLost'>,
  who: string,
): void {
  if (gl.isContextLost?.() === true)
    throw new TypeError(
      `${who}: the WebGL2 context is lost. Call preventDefault() in a "webglcontextlost" listener of its canvas, and call again after "webglcontextrestored".`,
    );
}

// Why: a loss invalidates each object for good, so an object tells a loss apart after the restore,
// also where a listener of the host stops the event. A browser answers `isSync` with no GPU call.
export function keptContext(gl: WebGL2RenderingContext): () => boolean {
  const made = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  return () => gl.isSync(made);
}
