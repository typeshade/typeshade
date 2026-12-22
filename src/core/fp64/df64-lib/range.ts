import { fn, abs, max, f32T, type ReadonlyNode } from '../../ir/index.js';

export const DF64_RANGE = {
  quotient: { above: 2 ** 96, down: 2 ** -32 },
  root: { above: 2 ** 96, down: 2 ** -32 },
  length: { above: 2 ** 62, down: 2 ** -66, below: 2 ** -40, up: 2 ** 86 },
} as const;

type F = ReadonlyNode<'f32'>;

export const df64_quotientScale = fn('df64_quotientScale', { a: f32T, b: f32T }, (p) =>
  max(abs(p.a), abs(p.b)).gt(DF64_RANGE.quotient.above).select(DF64_RANGE.quotient.down, 1.0),
);

export const df64_rootScale = fn('df64_rootScale', { a: f32T }, (p) =>
  p.a.gt(DF64_RANGE.root.above).select(DF64_RANGE.root.down, 1.0),
);

export const rootUnscale = (scale: F): F =>
  scale.lt(1.0).select(1 / Math.sqrt(DF64_RANGE.root.down), 1.0);

export const df64_lengthScale = fn('df64_lengthScale', { largest: f32T }, (p) =>
  p.largest
    .gt(DF64_RANGE.length.above)
    .select<'f32'>(
      DF64_RANGE.length.down,
      p.largest.lt(DF64_RANGE.length.below).select(DF64_RANGE.length.up, 1.0),
    ),
);

export const lengthUnscale = (scale: F): F =>
  scale
    .lt(1.0)
    .select<'f32'>(1 / DF64_RANGE.length.down, scale.gt(1.0).select(1 / DF64_RANGE.length.up, 1.0));
