import type { SpecificationBuiltinTexts } from '../../../form-types/specification-builtin.js';

const POINTS = ['The first point.', 'The second point.'];
const VECTORS = ['The first vector.', 'The second vector.'];
const SURFACE_NORMAL = 'The surface normal. It should be normalized.';

export const GEOMETRY_TEXTS: SpecificationBuiltinTexts['geometry'] = {
  length: {
    params: ['The vector whose length to take.'],
    vectorResult:
      'The length of `v`: the square root of the sum of the squares of its components. It has the component type of `v`: `f32` or `f64`.',
    scalarResult: 'The length of `v`, which is its absolute value. Its type is the type of `v`.',
    genericResult: 'The length of `v`. It is an `f64` for an `f64` vector, and an `f32` otherwise.',
  },
  distance: {
    params: POINTS,
    vectorResult:
      'The distance between `a` and `b`: the length of `a - b`. It has the component type of `a`: `f32` or `f64`.',
    scalarResult:
      'The distance between `a` and `b`: the absolute value of `a - b`. It is an `f64` when an argument is one, and an `f32` otherwise.',
    genericResult:
      'The distance between `a` and `b`. It is an `f64` for `f64` vectors, and an `f32` otherwise.',
  },
  dot: {
    params: VECTORS,
    vectorResult:
      'The dot product of `a` and `b`: the sum of the products of their components. It has the component type of `a`: `f32`, `i32`, `u32` or `f64`.',
    genericResult:
      'The dot product of `a` and `b`. It is an `f64` for `f64` vectors, and an `f32`, `i32` or `u32` otherwise.',
  },
  normalize: {
    params: ['The vector to normalize. It is not the zero vector.'],
    returns: 'The unit vector in the direction of `v`.',
  },
  reflect: {
    params: ['The incident vector.', SURFACE_NORMAL],
    returns: 'The reflection of `i` about `n`: `i - 2 * dot(n, i) * n`.',
  },
  faceForward: {
    params: [
      'The vector to orient: the surface normal.',
      'The incident vector.',
      'The reference vector.',
    ],
    returns: '`n` when `dot(nref, i)` is negative, and `-n` otherwise.',
  },
  refract: {
    params: [
      'The incident vector.',
      SURFACE_NORMAL,
      'The ratio of the indices of refraction. A scalar.',
    ],
    returns:
      'The refracted vector. At total internal reflection it is the zero vector. Its type is that of `i`.',
  },
  cross: {
    type: 'The vector type of `a` and `b`: `vec3` or `vec3f64`. They have one type.',
    params: [
      'The first vector. Its type is `vec3` or `vec3f64`.',
      'The second vector. It has the type of `a`.',
    ],
    returns:
      'The cross product of `a` and `b`: a vector that is perpendicular to both. Its type is that of `a`.',
    vec3Params: ['The first `vec3`.', 'The second `vec3`.'],
    vec3Result: 'The cross product of `a` and `b`: a `vec3` that is perpendicular to both.',
  },
  transposeParam: (columns, rows) =>
    `The \`mat${columns}x${rows}\` to transpose. It has ${columns} columns of \`vec${rows}\`.`,
  transposeResult: (columns, rows) =>
    `The transpose of \`m\`, a \`mat${rows}x${columns}\`. Its columns are the rows of \`m\`.`,
  wideTransposeParam: (size) =>
    `The \`mat${size}x${size}<f64>\` to transpose. It has ${size} columns of ${size} components.`,
  wideTransposeResult: (size) =>
    `The transpose of \`m\`, a \`mat${size}x${size}<f64>\`. Its columns are the rows of \`m\`.`,
  determinantParam: (type) => `The square matrix whose determinant to take, a \`${type}\`.`,
  determinantResult: (element) => `The determinant of \`m\`, an \`${element}\`.`,
};
