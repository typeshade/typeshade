import type { LeafValue } from '../../core/results/leaves.js';

export type Encoded = number | boolean | string | null;

export function encode(value: LeafValue): Encoded {
  if (value === undefined) return null;
  if (typeof value === 'boolean') return value;
  if (Object.is(value, -0)) return '-0';
  return Number.isFinite(value) ? value : String(value);
}

export function decode(value: Encoded): LeafValue {
  if (value === null) return undefined;
  return typeof value === 'string' ? Number(value) : value;
}
