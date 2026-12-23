import type { ExtensionTexts } from '../../form-types/atomic-extension.js';

export const EXTENSION_TEXTS: ExtensionTexts = {
  fill: {
    type: 'The type of `value`, and the element type of the array.',
    length: 'The length of the array.',
    param: 'The value that every element of the array holds.',
    returns: 'A new `array<T, N>` whose `N` elements all hold `value`.',
  },
  slot: 'The binding index in group 0 when it is the only argument. With `binding`, it is the bind group. Pass `{ group, binding }` to set both. Omit it to take the next free slot.',
  binding: 'The binding index inside the bind group that `slot` names.',
  uniform: {
    type: 'The type that the uniform buffer holds.',
    returns: 'A read-only view of the uniform buffer, of type `T`.',
  },
  storage: {
    type: 'The type that the storage buffer holds.',
    access: "The access mode: `'read_write'` or `'read'`. It defaults to `'read_write'`.",
    returns:
      "The storage buffer, of type `T`, that a program can write when `A` is `'read_write'`. Otherwise a read-only view of `T`.",
  },
  mod: {
    dividendType: 'The scalar type of `a`: `f32` or `f64`.',
    divisorType: 'The scalar type of `b`: `f32` or `f64`.',
    dividend: 'The dividend.',
    scalarDivisor: 'The divisor. The result takes its sign.',
    scalarResult:
      'The remainder of `a` divided by `b`, with the sign of `b`: an `f64` when an argument is one.',
    vectorDividend: 'The dividend, one value for each component.',
    vectorDivisor:
      'The divisor. One scalar applies to every component of `a`. The result takes its sign.',
    vectorResult: (type) =>
      `A \`${type}\` that holds the remainder of each component of \`a\` divided by \`b\`.`,
    genericType: 'The type of `a` and `b`: `f32`, `f64`, or a vector of one of them.',
    genericDividend: 'The dividend. For a vector, the remainder is taken for each component.',
    genericDivisor: 'The divisor, of the same type as `a`. The result takes its sign.',
    genericResult: 'The remainder of `a` divided by `b`, of the type `T`, with the sign of `b`.',
  },
  random: {
    param: 'The seed to hash: an `f32`, a `vec2` or a `vec3`.',
    returns: 'An `f32` in the range [0, 1], hashed from `seed`.',
  },
  clone: {
    type: 'The type of the value to copy, and of the copy.',
    param: 'The value to copy.',
    returns: 'A deep copy of `value`, of type `T`. A write to the copy does not change `value`.',
  },
  zip: {
    firstElement: 'The element type of `xs`.',
    secondElement: 'The element type of `ys`.',
    resultElement: 'The type that `f` returns, and the element type of the result.',
    length: 'The length of `xs`, `ys` and the result.',
    firstArray: 'The array whose elements `f` takes as its first argument.',
    secondArray:
      'The array whose elements `f` takes as its second argument. It has the length of `xs`.',
    combine:
      'The function to call for each index, with the element of `xs` and the element of `ys`. It may read the variables around it.',
    returns: 'A new `array<R, N>`. Element `i` is `f(xs[i], ys[i])`.',
  },
};
