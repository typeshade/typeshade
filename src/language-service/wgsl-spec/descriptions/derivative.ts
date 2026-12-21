import type { WgslSpecFunctions } from '../types.js';

export const WGSL_SPEC_DERIVATIVE: WgslSpecFunctions = {
  dpdx: [
    { signature: 'fn dpdx(e: T) -> T', parameterization: '`T` is f32 or vecN<f32>', description: 'Partial derivative of `e` with respect to window x coordinates. The result is the same as either `dpdxFine(e)` or `dpdxCoarse(e)`.\n\nReturns an indeterminate value if called in non-uniform control flow.' },
  ],
  dpdxCoarse: [
    { signature: 'fn dpdxCoarse(e: T) -> T', parameterization: '`T` is f32 or vecN<f32>', description: 'Returns the partial derivative of `e` with respect to window x coordinates using local differences. This may result in fewer unique positions than `dpdxFine(e)`.\n\nReturns an indeterminate value if called in non-uniform control flow.' },
  ],
  dpdxFine: [
    { signature: 'fn dpdxFine(e: T) -> T', parameterization: '`T` is f32 or vecN<f32>', description: 'Returns the partial derivative of `e` with respect to window x coordinates.\n\nReturns an indeterminate value if called in non-uniform control flow.' },
  ],
  dpdy: [
    { signature: 'fn dpdy(e: T) -> T', parameterization: '`T` is f32 or vecN<f32>', description: 'Partial derivative of `e` with respect to window y coordinates. The result is the same as either `dpdyFine(e)` or `dpdyCoarse(e)`.\n\nReturns an indeterminate value if called in non-uniform control flow.' },
  ],
  dpdyCoarse: [
    { signature: 'fn dpdyCoarse(e: T) -> T', parameterization: '`T` is f32 or vecN<f32>', description: 'Returns the partial derivative of `e` with respect to window y coordinates using local differences. This may result in fewer unique positions than `dpdyFine(e)`.\n\nReturns an indeterminate value if called in non-uniform control flow.' },
  ],
  dpdyFine: [
    { signature: 'fn dpdyFine(e: T) -> T', parameterization: '`T` is f32 or vecN<f32>', description: 'Returns the partial derivative of `e` with respect to window y coordinates.\n\nReturns an indeterminate value if called in non-uniform control flow.' },
  ],
  fwidth: [
    { signature: 'fn fwidth(e: T) -> T', parameterization: '`T` is f32 or vecN<f32>', description: 'Returns `abs(dpdx(e)) + abs(dpdy(e))`.\n\nReturns an indeterminate value if called in non-uniform control flow.' },
  ],
  fwidthCoarse: [
    { signature: 'fn fwidthCoarse(e: T) -> T', parameterization: '`T` is f32 or vecN<f32>', description: 'Returns `abs(dpdxCoarse(e)) + abs(dpdyCoarse(e))`.\n\nReturns an indeterminate value if called in non-uniform control flow.' },
  ],
  fwidthFine: [
    { signature: 'fn fwidthFine(e: T) -> T', parameterization: '`T` is f32 or vecN<f32>', description: 'Returns `abs(dpdxFine(e)) + abs(dpdyFine(e))`.\n\nReturns an indeterminate value if called in non-uniform control flow.' },
  ],
};
