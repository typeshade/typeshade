import type { DocTexts } from '../../types.js';

export const GEOMETRY_TEXTS: DocTexts = {
  reflect:
    'Reflects the incident vector `i` about the normal `n`: `i - 2 * dot(n, i) * n`. `n` should be normalized. Same shape in, same shape out.',
  refract:
    'Refracts the incident vector `i` through a surface with normal `n` and ratio of indices `eta`; returns the zero vector on total internal reflection. Both vectors should be normalized.',
  faceForward:
    'Returns `n` if `dot(nref, i)` is negative, else `-n`: the normal that faces the incident vector. `faceforward` on GLSL.',
  transpose: 'Returns the transpose of the matrix `m`.',
  determinant:
    'Returns the determinant of the square matrix `m`: an `f64` for a matrix of `f64`, and an `f32` otherwise.',
  length:
    'Returns the length (magnitude) of the vector `v`, computed as the square root of the sum of squared components.',
  distance: 'Returns the Euclidean distance between `a` and `b`, computed as `length(a - b)`.',
  dot: 'Returns the dot product of the vectors `a` and `b`: the sum of products of corresponding components. Reduces a vector to a scalar.',
  cross:
    'Computes the cross product of the three-component vectors `a` and `b`. Undefined for other vector shapes.',
  normalize:
    "Returns a unit vector in the same direction as `v`, computed by dividing each component by the vector's length. For the zero vector the GPU result is undefined, and the CPU oracle returns NaN in each component.",
};
