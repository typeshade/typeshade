import type { SpecificationBuiltinTexts } from '../../../form-types/specification-builtin.js';

export const DERIVATIVE_TEXTS: SpecificationBuiltinTexts['derivatives'] = {
  param: 'The value whose change between neighbouring fragments to measure.',
  returns: {
    dpdx: 'The partial derivative of `x` with respect to the window x coordinate. The device picks the fine or the coarse form.',
    dpdy: 'The partial derivative of `x` with respect to the window y coordinate. The device picks the fine or the coarse form.',
    fwidth: 'The sum of the magnitudes of the derivatives of `x`: `abs(dpdx(x)) + abs(dpdy(x))`.',
    dpdxCoarse:
      'The partial derivative of `x` with respect to the window x coordinate, from local differences. It may take fewer distinct values than `dpdxFine`.',
    dpdxFine:
      'The partial derivative of `x` with respect to the window x coordinate, from local differences. It may take more distinct values than `dpdxCoarse`.',
    dpdyCoarse:
      'The partial derivative of `x` with respect to the window y coordinate, from local differences. It may take fewer distinct values than `dpdyFine`.',
    dpdyFine:
      'The partial derivative of `x` with respect to the window y coordinate, from local differences. It may take more distinct values than `dpdyCoarse`.',
    fwidthCoarse:
      'The sum of the magnitudes of the coarse derivatives of `x`: `abs(dpdxCoarse(x)) + abs(dpdyCoarse(x))`.',
    fwidthFine:
      'The sum of the magnitudes of the fine derivatives of `x`: `abs(dpdxFine(x)) + abs(dpdyFine(x))`.',
  },
};
