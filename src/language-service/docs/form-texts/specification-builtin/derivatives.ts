import type { FormTexts } from '../types.js';
import { merged, shaped } from './shapes.js';
import type { Kind } from './shapes.js';

const PARAM = 'The value whose change between neighbouring fragments to measure.';

const derivative = (name: string, returns: string): FormTexts => {
  const entry = (kind: Kind) =>
    shaped({ kind, domain: 'f32_f16', names: ['x'], f64: true }, { params: [PARAM], returns });
  return {
    [`fn ${name}(f32) -> f32`]: entry('plain'),
    [`fn ${name}<N: num>(vec<N, f32>) -> vec<N, f32>`]: entry('vec'),
    [`${name}(T)`]: entry('generic'),
  };
};

export const DERIVATIVE_FORM_TEXTS: FormTexts = merged(
  derivative(
    'dpdx',
    'The partial derivative of `x` with respect to the window x coordinate. The device picks the fine or the coarse form.',
  ),
  derivative(
    'dpdy',
    'The partial derivative of `x` with respect to the window y coordinate. The device picks the fine or the coarse form.',
  ),
  derivative(
    'fwidth',
    'The sum of the magnitudes of the derivatives of `x`: `abs(dpdx(x)) + abs(dpdy(x))`.',
  ),
  derivative(
    'dpdxCoarse',
    'The partial derivative of `x` with respect to the window x coordinate, from local differences. It may take fewer distinct values than `dpdxFine`.',
  ),
  derivative(
    'dpdxFine',
    'The partial derivative of `x` with respect to the window x coordinate, from local differences. It may take more distinct values than `dpdxCoarse`.',
  ),
  derivative(
    'dpdyCoarse',
    'The partial derivative of `x` with respect to the window y coordinate, from local differences. It may take fewer distinct values than `dpdyFine`.',
  ),
  derivative(
    'dpdyFine',
    'The partial derivative of `x` with respect to the window y coordinate, from local differences. It may take more distinct values than `dpdyCoarse`.',
  ),
  derivative(
    'fwidthCoarse',
    'The sum of the magnitudes of the coarse derivatives of `x`: `abs(dpdxCoarse(x)) + abs(dpdyCoarse(x))`.',
  ),
  derivative(
    'fwidthFine',
    'The sum of the magnitudes of the fine derivatives of `x`: `abs(dpdxFine(x)) + abs(dpdyFine(x))`.',
  ),
);
