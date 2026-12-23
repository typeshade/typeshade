import type { DocTexts } from '../../types.js';

export const DERIVATIVE_TEXTS: DocTexts = {
  fwidth:
    'Returns the sum of the absolute screen-space derivatives of `x` in both directions, `abs(dpdx(x)) + abs(dpdy(x))`, componentwise over vectors. Fragment stage only; the CPU oracle returns zero.',
  dpdxCoarse:
    'The partial derivative of `x` with respect to the window x coordinate, computed at the coarser granularity. Fragment stage only; `dFdx` on GLSL, which picks its own granularity; the CPU oracle returns zero.',
  dpdxFine:
    'The partial derivative of `x` with respect to the window x coordinate, computed at the finer granularity. Fragment stage only; `dFdx` on GLSL, which picks its own granularity; the CPU oracle returns zero.',
  dpdyCoarse:
    'The partial derivative of `x` with respect to the window y coordinate, computed at the coarser granularity. Fragment stage only; `dFdy` on GLSL; the CPU oracle returns zero.',
  dpdyFine:
    'The partial derivative of `x` with respect to the window y coordinate, computed at the finer granularity. Fragment stage only; `dFdy` on GLSL; the CPU oracle returns zero.',
  fwidthCoarse:
    '`abs(dpdxCoarse(x)) + abs(dpdyCoarse(x))`. Fragment stage only; `fwidth` on GLSL; the CPU oracle returns zero.',
  fwidthFine:
    '`abs(dpdxFine(x)) + abs(dpdyFine(x))`. Fragment stage only; `fwidth` on GLSL; the CPU oracle returns zero.',
  dpdx: 'Returns the partial derivative of `x` with respect to the window x coordinate, componentwise over vectors. Fragment stage only (`dFdx` on GLSL); the CPU oracle returns zero.',
  dpdy: 'Returns the partial derivative of `x` with respect to the window y coordinate, componentwise over vectors. Fragment stage only (`dFdy` on GLSL); the CPU oracle returns zero.',
};
