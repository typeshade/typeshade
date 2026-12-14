import type { Geometry } from '../geometry.js';

const MOST_GLINT = 2147483647;

export function checkGlGeometryLimits(geometry: Geometry): void {
  const { firstVertex, baseVertex } = geometry;
  if (baseVertex !== undefined && baseVertex !== 0)
    throw new TypeError(
      `A draw with baseVertex ${baseVertex} is not supported yet on the WebGL2 tier (Rule 11.11).`,
    );
  if (firstVertex !== undefined && firstVertex > MOST_GLINT)
    throw new TypeError(
      `not supported yet on the WebGL2 tier (Rule 11.11): firstVertex ${firstVertex} passes ${MOST_GLINT}.`,
    );
}
