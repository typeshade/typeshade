"use typeshade";

// ═══ typeshade/random: the generators and hashes a kernel draws from (change 0072, §73) ═══
//
// A common module (Rule 11.20): every function is written here, in "use typeshade", and gives on
// WebGPU, on WebGL2 and on the CPU tier the bits the CPU oracle gives. The device face is the
// three scalar helpers, which a "use typeshade" file imports into its own kernel or entry. The
// host face is the two kernel functions, which host code calls over Resident arrays, alone or in
// a fuse scope, and `generator(seed)` of `./generator.ts`, the same hash and the same mapping over
// a counter on the host (decision D5). `./index.ts` is baked from this file by
// `scripts/bake-common-modules.ts`.

/**
 * Advances a xorshift32 random state by one step.
 *
 * @param state - The current state. It must not be `0`.
 * @returns The next state.
 * @remarks The state `0` stays `0` for ever, so seed the generator with a non-zero number.
 */
export function xorshift32(state: u32): u32 {
  let x = state;
  x = x ^ (x << 13);
  x = x ^ (x >> 17);
  x = x ^ (x << 5);
  return x;
}

/**
 * Mixes a 32-bit integer into a well-scattered 32-bit integer, for a random number that depends on
 * an index only.
 *
 * @param x - The number to mix, for instance an element index or a seed.
 * @returns A 32-bit number. The function maps each 32-bit word to a different word (a bijection),
 * and inputs that are close give outputs that are far apart.
 */
export function hash32(x: u32): u32 {
  let h = x ^ (x >> 16);
  h = h * 0x7feb352d;
  h = h ^ (h >> 15);
  h = h * 0x846ca68b;
  h = h ^ (h >> 16);
  return h;
}

/**
 * Turns a random 32-bit integer into a number in `[0, 1)`: `(word >> 8) / 2^24`.
 *
 * @param word - A random 32-bit integer, for instance from `hash32` or `xorshift32`.
 * @returns A number from `0` up to but not including `1`, with 24 bits of precision.
 * @remarks Only the 24 high bits of `word` count. The result is exact in a 32-bit float, so one
 * `word` gives the same number on the GPU and on the CPU.
 */
export function uniform(word: u32): f32 {
  return f32(word >> 8) * (1. / 16777216.);
}

/**
 * Fills `out` with random numbers in `[0, 1)`: `out[i] = uniform(hash32(seed ^ i))`.
 *
 * @param out - Receives the numbers; its length decides how many are made, and it needs no clearing
 * first.
 * @param seed - Chooses the sequence. The same seed always gives the same numbers. Element `i` uses
 * `seed ^ i`, so seeds that differ only in their low bits give mostly the same numbers in another
 * order. Hash a seed, for instance with `hash32`, to get independent sequences.
 * @remarks Element `i` depends on `seed` and `i` only, so the result is the same on the GPU and on
 * the CPU, and `generator(seed)` gives the same numbers in the same order.
 */
export function fillUniform(out: array<f32>, seed: u32): void {
  for (let i: u32 = 0; i < out.length; i++) out[i] = uniform(hash32(seed ^ i));
}

/**
 * Fills `out` with random 32-bit integers: `out[i] = hash32(seed ^ i)`.
 *
 * @param out - Receives the integers; its length decides how many are made, and it needs no
 * clearing first.
 * @param seed - Chooses the sequence. The same seed always gives the same numbers. Element `i` uses
 * `seed ^ i`, so seeds that differ only in their low bits give mostly the same numbers in another
 * order. Hash a seed, for instance with `hash32`, to get independent sequences.
 * @remarks These are the integers that `fillUniform` maps into `[0, 1)`. Use them when you need the
 * bits, for instance one seed for each element or a coin flip with a bit mask.
 */
export function fillWords(out: array<u32>, seed: u32): void {
  for (let i: u32 = 0; i < out.length; i++) out[i] = hash32(seed ^ i);
}
