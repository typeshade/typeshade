import type { ElementKind } from '../resident.js';
import type { Layout } from '../host-entry.js';

export function fitsKey(key: 'u32' | 'i32' | 'f32', k: unknown): boolean {
  if (typeof k !== 'number') return false;
  if (key === 'f32') return Number.isNaN(k) || Math.fround(k) === k;
  if (!Number.isInteger(k)) return false;
  return key === 'u32' ? k >= 0 && k <= 0xffffffff : k >= -0x80000000 && k <= 0x7fffffff;
}

export function describe(v: unknown): string {
  if (v === null) return 'null';
  if (typeof v === 'number') return Object.is(v, -0) ? '-0' : String(v);
  if (typeof v === 'string') return JSON.stringify(v);
  if (typeof v !== 'object') return `a ${typeof v}`;
  return `a ${(v as object).constructor?.name ?? 'object'}`;
}

export function wordsOf(v: unknown, elem: ElementKind | undefined): number[] {
  const xs = (Array.isArray(v) ? v.flat() : [v]) as unknown[];
  if (elem?.k === 'bool') return xs.map((x) => (x === true ? 1 : 0));
  if (elem?.k === 'key') return xs.map((x) => elem.m.indexOf(x as string));
  return xs as number[];
}

export function blank(l: Layout): unknown {
  if (l.k === 'o') return Object.fromEntries(l.f.map(([name, , fl]) => [name, blank(fl)]));
  if (l.k === 'a' && l.n !== null) return Array.from({ length: l.n }, () => blank(l.e));
  return undefined;
}
