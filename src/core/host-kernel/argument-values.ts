import type { ElementKind } from '../resident.js';
import type { Layout } from '../host-entry.js';

/** Whether `k` is a key of the type `key`: an integer in its range, or a number an f32 holds
 *  (`NaN` among them). */
export function fitsKey(key: 'u32' | 'i32' | 'f32', k: unknown): boolean {
  if (typeof k !== 'number') return false;
  if (key === 'f32') return Number.isNaN(k) || Math.fround(k) === k;
  if (!Number.isInteger(k)) return false;
  return key === 'u32' ? k >= 0 && k <= 0xffffffff : k >= -0x80000000 && k <= 0x7fffffff;
}

/** A value as a refusal names it. */
export function describe(v: unknown): string {
  if (v === null) return 'null';
  if (typeof v === 'number') return Object.is(v, -0) ? '-0' : String(v);
  if (typeof v === 'string') return JSON.stringify(v);
  if (typeof v !== 'object') return `a ${typeof v}`;
  return `a ${(v as object).constructor?.name ?? 'object'}`;
}

/** The words of one element `v` of a result as the `Buffer` holds them: a vector's or a
 *  matrix's components one after another, a `bool` 0 or 1, a key its id (Amendment A12, Q1, Q2
 *  and Q4). */
export function wordsOf(v: unknown, elem: ElementKind | undefined): number[] {
  const xs = (Array.isArray(v) ? v.flat() : [v]) as unknown[];
  if (elem?.k === 'bool') return xs.map((x) => (x === true ? 1 : 0));
  if (elem?.k === 'key') return xs.map((x) => elem.m.indexOf(x as string));
  return xs as number[];
}

/** An empty value `readInto` fills for layout `l`: an object for a struct, a list of the right
 *  length for an array with a size, and nothing for the rest, which it makes itself. */
export function blank(l: Layout): unknown {
  if (l.k === 'o') return Object.fromEntries(l.f.map(([name, , fl]) => [name, blank(fl)]));
  if (l.k === 'a' && l.n !== null) return Array.from({ length: l.n }, () => blank(l.e));
  return undefined;
}
