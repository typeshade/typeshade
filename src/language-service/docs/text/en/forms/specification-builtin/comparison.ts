import type { SpecificationBuiltinTexts } from '../../../form-types/specification-builtin.js';

const LESSER_OR_GREATER = { min: 'the lesser', max: 'the greater' } as const;

export const COMPARISON_TEXTS: SpecificationBuiltinTexts['comparison'] = {
  extremum: {
    values: {
      min: {
        params: ['The first value to compare.', 'The second value to compare.'],
        returns: 'The lesser of `a` and `b`.',
      },
      max: {
        params: ['The first value to compare.', 'The second value to compare.'],
        returns: 'The greater of `a` and `b`.',
      },
    },
    vectorParam: (type) => `The \`${type}\` to compare.`,
    scalarParam: (scalarType) =>
      `The \`${scalarType}\` that every component of \`a\` is compared with.`,
    broadcastResult: (which, type) =>
      `A \`${type}\`. Each component is ${LESSER_OR_GREATER[which]} of that component of \`a\` and \`b\`.`,
    wideFirst: (type) => `The first \`${type}\` to compare.`,
    wideSecond: (type) => `The second \`${type}\` to compare.`,
    wideResult: (which, type) =>
      `A \`${type}\`. Each component is ${LESSER_OR_GREATER[which]} of the same components of \`a\` and \`b\`.`,
    wideScalarParam: 'The scalar that every component of `a` is compared with.',
    elementType: 'The element type of `xs`.',
    arrayParam: 'The array whose elements to compare.',
    arrayResult: {
      min: 'The least element of `xs`, of its element type.',
      max: 'The greatest element of `xs`, of its element type.',
    },
    arraySummary: {
      min: 'Returns the least element of the array `xs`.',
      max: 'Returns the greatest element of the array `xs`.',
    },
  },
  step: {
    params: ['The edge value that `x` is compared with.', 'The value to compare with `edge`.'],
    returns: '1 where `edge` is less than or equal to `x`, and 0 elsewhere.',
  },
  clamp: {
    params: [
      'The value to clamp.',
      'The lower bound. It is not greater than `high`.',
      'The upper bound. It is not less than `low`.',
    ],
    returns: '`x` limited to the range from `low` to `high`: `min(max(x, low), high)`.',
  },
  smoothstep: {
    params: [
      'The lower edge. At or below it the result is 0.',
      'The upper edge. At or above it the result is 1. It is greater than `edge0`: WGSL defines crossed edges, but GLSL ES 3.00 leaves them undefined.',
      'The value to interpolate.',
    ],
    returns:
      '0 where `x` is at most `edge0`, 1 where it is at least `edge1`, and a smooth Hermite blend between.',
  },
  fma: {
    params: ['The first factor.', 'The second factor.', 'The addend.'],
    returns: '`a * b + c`.',
  },
  atan2: {
    params: [
      'The numerator of the ratio `y/x`: the y coordinate of the point.',
      'The denominator of the ratio `y/x`: the x coordinate of the point.',
    ],
    returns:
      'The angle in radians, in [-π, π], whose tangent is `y/x`. The signs of `y` and `x` pick the quadrant.',
  },
  atanOfPointSummary:
    'Returns the arctangent of `y/x` (in radians), using the signs of both arguments to determine the quadrant, taking arguments in the order `(y, x)`. Compiles to `atan2(y, x)` on WGSL and `atan(y, x)` on GLSL.',
};
