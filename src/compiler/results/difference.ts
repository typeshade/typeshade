import type { LeafValue } from '../../core/results/leaves.js';

export type Difference =
  | { readonly kind: 'other' | 'sign' }
  | { readonly kind: 'zero' | 'percent'; readonly amount: number };

const RANK = { other: 3, zero: 2, percent: 1, sign: 0 } as const;

export function differenceOf(
  before: LeafValue,
  after: LeafValue,
  float: boolean,
  scale: number = typeof before === 'number' ? Math.abs(before) : 0,
): Difference | undefined {
  if (Object.is(before, after)) return undefined;
  if (!float || typeof before !== 'number' || typeof after !== 'number') return { kind: 'other' };
  if (!Number.isFinite(before) || !Number.isFinite(after)) return { kind: 'other' };
  if (before === after) return { kind: 'sign' };
  const delta = Math.abs(after - before);
  return scale === 0
    ? { kind: 'zero', amount: delta }
    : { kind: 'percent', amount: (delta / scale) * 100 };
}

export function larger(a: Difference | undefined, b: Difference): boolean {
  if (a === undefined) return true;
  if (a.kind !== b.kind) return RANK[b.kind] > RANK[a.kind];
  return 'amount' in a && 'amount' in b && b.amount > a.amount;
}

export const byLargest = (a: Difference, b: Difference): number =>
  larger(a, b) ? 1 : larger(b, a) ? -1 : 0;

export const scaleOf = (values: readonly LeafValue[]): number =>
  values.reduce<number>(
    (most, v) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(most, Math.abs(v)) : most),
    0,
  );
