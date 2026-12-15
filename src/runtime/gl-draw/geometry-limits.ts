import type { Geometry } from '../geometry.js';

export const MOST_GLINT = 2147483647;

export function checkGlGeometryLimits(geometry: Geometry): void {
  const { firstVertex } = geometry;
  if (firstVertex !== undefined) checkGlFirstVertex(firstVertex);
}

export function checkGlFirstVertex(firstVertex: number): void {
  if (firstVertex > MOST_GLINT)
    throw new TypeError(
      `not supported yet on the WebGL2 tier (Rule 11.11): firstVertex ${firstVertex} passes ${MOST_GLINT}.`,
    );
}
