import type { DocTexts } from '../../types.js';

export const COLLECTION_TEXTS: DocTexts = {
  zip: 'A fixed-size array built from the arrays `xs` and `ys` of one length, element by element: `zip(xs, ys, (a, b) => a * b)`. Unrolled into one call of `f` per element; the function may read the variables around it.',
  structuredClone:
    'A deep copy of `value`, as in JavaScript: `const b = structuredClone(a)` gives a struct or an array whose fields and elements are its own, so a write to `b` does not change `a`. An instance of a class is not copied this way yet; build one with `new`.',
  array:
    'Builds an `array<T, N>` from exactly N `values` of type T. Without type arguments, `array(v1, v2, ..., vN)` reads T and N off the values, as WGSL does; `array<T, N>(v1, ..., vN)` names them, and `array<T, N>()` is the zero value, every element the zero of its type. An array has the methods `map`, `forEach`, `some`, `every` and `reduce`, each a counted loop over its elements that calls the function it is handed with the element, its `i32` index and the array.',
  fill: 'Creates an `array<T, N>` where every element is `value`; requires type arguments `fill<T, N>(value)`.',
  random:
    'Returns an `f32` in the range [0, 1] hashed from `seed`, an `f32`, `vec2` or `vec3`, emitted as `fract(sin(dot(seed, k)) * 43758.5453123)`. One seed is one value in the IR and NOT on a GPU: WGSL bounds `sin` to 2^-11 absolute error on [-PI, PI] and not at all outside it, which is where this hash lives, so the driver decides the answer (surface section 55 has the measurements; #181 replaces the hash with an exact integer one). There is no unseeded form: `Math.random()` without a seed does not compile.',
};
