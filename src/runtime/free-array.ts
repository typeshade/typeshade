import { describe } from '../core/host-entry.js';
import { makeResident, type ZeroedElement } from '../core/resident.js';
import { defaultDevice } from './default-device.js';
import type { array as HostArray } from './host-types.js';
import { install as installArrays } from './parts/arrays.js';
import { globalRegion } from './region.js';
import {
  makeBuffer,
  type Buffer,
  type ElementOfTyped,
  type ResourceClass,
  type ScalarArray,
  type Some,
  type ZeroedBufferElement,
} from './resource.js';

installArrays();

/**
 * A host value of an array with no size, or the function that makes a storage array (change
 * 0138). As a type it is the host type family's `array<T>` (change 0116, Rule 8.21): the typed
 * array of `T`'s scalar, or an array of structs, and a `Buffer` of the scalars (Amendment A10,
 * Q-I).
 *
 * Exported from `typeshade/runtime`.
 */
export type array<T, N extends number = number> = HostArray<T, N>;

/**
 * A storage array of the structs of `cls` that `data` holds (change 0138, R9), a `Buffer`; or,
 * with a typed array, a `Buffer` of its scalars that keeps it on the device across calls
 * (Amendment A1: `array(xs)` replaces `resident(xs)`; Amendment A10, Q-I): a `Buffer<f32>` for a
 * `Float32Array` or a `number[]`, and so on; or, with a length and an element, a zeroed `Buffer` of scalars. What
 * it makes belongs to the device in use (`using _ = device.use()`), or to the default owner when
 * none is in use (R3): a `Buffer` of scalars is the one `device.array()` makes.
 *
 * Exported from `typeshade/runtime`.
 *
 * @param cls - an exported class of a `.shade.ts`, whose elements `data` holds; each element
 *   gives some of its fields, and the others are zero.
 * @returns a `Buffer<T>`.
 * @throws `TypeError` as {@link zeros} does, for `data` that is no array, for a value that is not
 *   an array (Amendment A11, Q3: write `uniform(Class, init)`, or pass the value to the call), and
 *   for an array that holds anything but numbers (A11, Q4: write `array(Class, data)` for
 *   structs).
 */
export function array<T extends object>(
  cls: ResourceClass<T, 'set'>,
  data: readonly Some<T>[],
): Buffer<T>;
export function array<T extends ScalarArray>(value: T): Buffer<ElementOfTyped<T>>;
export function array(value: readonly number[]): Buffer<number>;
export function array<E extends ZeroedElement>(
  length: number,
  element: E,
): Buffer<ZeroedBufferElement<E>>;
export function array(...args: unknown[]): unknown {
  const [first, second] = args;
  if (typeof first === 'function' && args.length === 2) {
    if (
      typeof second !== 'object' ||
      second === null ||
      typeof (second as ArrayLike<unknown>).length !== 'number'
    )
      throw new TypeError(
        `array(): takes an array of the elements' values, got ${describe(second)}.`,
      );
    return makeBuffer(
      globalRegion(),
      first,
      (second as ArrayLike<unknown>).length,
      second,
      'array()',
    );
  }
  const device = defaultDevice() as
    { arrayAs(at: string, a: readonly unknown[]): unknown } | undefined;
  if (device !== undefined) return device.arrayAs('array()', args);
  return makeResident('array()', args);
}
