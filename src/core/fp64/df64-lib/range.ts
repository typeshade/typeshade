import { fn, abs, max, f32T, type ReadonlyNode } from '../../ir/index.js';

export const DF64_RANGE = {
  quotient: { above: 2 ** 96, down: 2 ** -32, below: 2 ** -32, up: 2 ** 64 },
  root: { above: 2 ** 96, down: 2 ** -32, below: 2 ** -32, up: 2 ** 64 },
  length: { above: 2 ** 62, down: 2 ** -66, below: 2 ** -40, up: 2 ** 86 },
  mix: { above: 2 ** 100, down: 2 ** -1 },
  factor: { below: 2 ** -33, up: 2 ** 32 },
} as const;

type F = ReadonlyNode<'f32'>;
interface Bounds {
  readonly above: number;
  readonly down: number;
  readonly below: number;
  readonly up: number;
}

const scaleOf = (largest: F, { above, down, below, up }: Bounds): F =>
  largest.gt(above).select<'f32'>(down, largest.lt(below).select(up, 1.0));

const unscaleOf = (scale: F, down: number, up: number): F =>
  scale.lt(1.0).select<'f32'>(1 / down, scale.gt(1.0).select(1 / up, 1.0));

export const df64_quotientScale = fn('df64_quotientScale', { a: f32T, b: f32T }, (p) =>
  scaleOf(max(abs(p.a), abs(p.b)), DF64_RANGE.quotient),
);

export const df64_rootScale = fn('df64_rootScale', { a: f32T }, (p) =>
  scaleOf(p.a, DF64_RANGE.root),
);

export const rootUnscale = (scale: F): F =>
  unscaleOf(scale, Math.sqrt(DF64_RANGE.root.down), Math.sqrt(DF64_RANGE.root.up));

export const df64_lengthScale = fn('df64_lengthScale', { largest: f32T }, (p) =>
  scaleOf(p.largest, DF64_RANGE.length),
);

export const lengthUnscale = (scale: F): F =>
  unscaleOf(scale, DF64_RANGE.length.down, DF64_RANGE.length.up);

export const df64_mixScale = fn('df64_mixScale', { a: f32T, b: f32T }, (p) =>
  max(abs(p.a), abs(p.b)).gt(DF64_RANGE.mix.above).select(DF64_RANGE.mix.down, 1.0),
);

export const mixUnscale = (scale: F): F => scale.lt(1.0).select(1 / DF64_RANGE.mix.down, 1.0);

// Why: the low part of a tiny factor is subnormal, and a device that flushes loses it. The bound times
// the scale is a half, so the scaled product of a tiny factor and any other does not overflow.
export const isTinyFactor = (a: F): ReadonlyNode<'bool'> => abs(a).lt(DF64_RANGE.factor.below);
