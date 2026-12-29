import { refuseLostContext } from './gl-lost-context.js';
import type { WebGL2RenderingContext } from './gl-types.js';

type SizedGl = Pick<WebGL2RenderingContext, 'getParameter' | 'MAX_TEXTURE_SIZE' | 'isContextLost'>;
type VolumeGl = SizedGl & Pick<WebGL2RenderingContext, 'MAX_3D_TEXTURE_SIZE'>;

const LEAST_MAX_3D_SIDE = 256;

// Why: 2048 is the least MAX_TEXTURE_SIZE that WebGL2 permits, so such a side fits every context.
export const DATA_WIDTH = 2048;

export interface DataTextureSize {
  readonly w: number;
  readonly h: number;
}

export function dataTextureSize(gl: SizedGl, elements: number, what: string): DataTextureSize {
  const count = Math.max(1, elements);
  const w = Math.min(count, DATA_WIDTH);
  const h = Math.ceil(count / w);
  if (h <= DATA_WIDTH) return { w, h };
  refuseLostContext(gl, what);
  const most = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  if (h <= most) return { w, h };
  if (count <= most * most) return { w: most, h: Math.ceil(count / most) };
  throw new TypeError(
    `${what} holds ${String(count)} elements of 4 bytes, and a data texture of this WebGL2 context holds at most ${String(most * most)} (MAX_TEXTURE_SIZE is ${String(most)}). More is not supported yet on the WebGL2 tier (Rule 11.8).`,
  );
}

export function checkTextureSize(gl: SizedGl, w: number, h: number, what: string): void {
  if (w <= DATA_WIDTH && h <= DATA_WIDTH) return;
  refuseLostContext(gl, what);
  const most = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  if (w > most || h > most)
    throw new TypeError(
      `${what} is ${String(w)}x${String(h)}, and a texture of this WebGL2 context is at most ${String(most)}x${String(most)} (MAX_TEXTURE_SIZE).`,
    );
}

export function checkVolumeSize(gl: VolumeGl, w: number, h: number, d: number, what: string): void {
  if (w <= LEAST_MAX_3D_SIDE && h <= LEAST_MAX_3D_SIDE && d <= LEAST_MAX_3D_SIDE) return;
  refuseLostContext(gl, what);
  const most = gl.getParameter(gl.MAX_3D_TEXTURE_SIZE) as number;
  if (w > most || h > most || d > most)
    throw new TypeError(
      `${what} is ${String(w)}x${String(h)}x${String(d)}, and a 3D texture of this WebGL2 context is at most ${String(most)}x${String(most)}x${String(most)} (MAX_3D_TEXTURE_SIZE).`,
    );
}
