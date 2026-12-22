import type { FormTexts } from '../types.js';

const SLOT =
  'The binding index in group 0 when it is the only argument. With `binding`, it is the bind group. Pass `{ group, binding }` to set both. Omit it to take the next free slot.';
const BINDING = 'The binding index inside the bind group that `slot` names.';

const MOD_SCALAR_DIVISOR = 'The divisor. The result takes its sign.';
const MOD_VECTOR_DIVISOR =
  'The divisor. One scalar applies to every component of `a`. The result takes its sign.';

export const EXTENSION_FORM_TEXTS: FormTexts = {
  'fill(T)': {
    typeParams: {
      T: 'The type of `value`, and the element type of the array.',
      N: 'The length of the array.',
    },
    params: ['The value that every element of the array holds.'],
    returns: 'A new `array<T, N>` whose `N` elements all hold `value`.',
  },
  'uniform(number | { group?: number; binding?: number }, number)': {
    typeParams: { T: 'The type that the uniform buffer holds.' },
    params: [SLOT, BINDING],
    returns: 'A read-only view of the uniform buffer, of type `T`.',
  },
  'storage(number | { group?: number; binding?: number }, number)': {
    typeParams: {
      T: 'The type that the storage buffer holds.',
      A: "The access mode: `'read_write'` or `'read'`. It defaults to `'read_write'`.",
    },
    params: [SLOT, BINDING],
    returns:
      "The storage buffer, of type `T`, that a program can write when `A` is `'read_write'`. Otherwise a read-only view of `T`.",
  },
  'mod(A, B)': {
    typeParams: {
      A: 'The scalar type of `a`: `f32` or `f64`.',
      B: 'The scalar type of `b`: `f32` or `f64`.',
    },
    params: ['The dividend.', MOD_SCALAR_DIVISOR],
    returns:
      'The remainder of `a` divided by `b`, with the sign of `b`: an `f64` when an argument is one.',
  },
  'mod(vec2, number)': {
    params: ['The dividend, one value for each component.', MOD_VECTOR_DIVISOR],
    returns: 'A `vec2` that holds the remainder of each component of `a` divided by `b`.',
  },
  'mod(vec3, number)': {
    params: ['The dividend, one value for each component.', MOD_VECTOR_DIVISOR],
    returns: 'A `vec3` that holds the remainder of each component of `a` divided by `b`.',
  },
  'mod(vec4, number)': {
    params: ['The dividend, one value for each component.', MOD_VECTOR_DIVISOR],
    returns: 'A `vec4` that holds the remainder of each component of `a` divided by `b`.',
  },
  ...Object.fromEntries(
    [2, 3, 4].map((size) => [
      `mod(vec${String(size)}f64, number)`,
      {
        params: ['The dividend, one value for each component.', MOD_VECTOR_DIVISOR],
        returns: `A \`vec${String(size)}f64\` that holds the remainder of each component of \`a\` divided by \`b\`.`,
      },
    ]),
  ),
  'mod(T, T)': {
    typeParams: { T: 'The type of `a` and `b`: `f32`, `f64`, or a vector of one of them.' },
    params: [
      'The dividend. For a vector, the remainder is taken for each component.',
      'The divisor, of the same type as `a`. The result takes its sign.',
    ],
    returns: 'The remainder of `a` divided by `b`, of the type `T`, with the sign of `b`.',
  },
  'random(f32 | vec2 | vec3)': {
    params: ['The seed to hash: an `f32`, a `vec2` or a `vec3`.'],
    returns: 'An `f32` in the range [0, 1], hashed from `seed`.',
  },
  'structuredClone(T)': {
    typeParams: { T: 'The type of the value to copy, and of the copy.' },
    params: ['The value to copy.'],
    returns: 'A deep copy of `value`, of type `T`. A write to the copy does not change `value`.',
  },
  'zip(array<A, N>, array<B, N>, (a: A, b: B) => R)': {
    typeParams: {
      A: 'The element type of `xs`.',
      B: 'The element type of `ys`.',
      R: 'The type that `f` returns, and the element type of the result.',
      N: 'The length of `xs`, `ys` and the result.',
    },
    params: [
      'The array whose elements `f` takes as its first argument.',
      'The array whose elements `f` takes as its second argument. It has the length of `xs`.',
      'The function to call for each index, with the element of `xs` and the element of `ys`. It may read the variables around it.',
    ],
    returns: 'A new `array<R, N>`. Element `i` is `f(xs[i], ys[i])`.',
  },
};
