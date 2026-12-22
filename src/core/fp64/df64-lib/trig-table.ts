import type { ReadonlyNode } from '../../ir/index.js';

export const DF64_TRIG_CONSTANTS = {
  TWO_PI: 2 * Math.PI,
  PI_2: Math.PI / 2,
  PI_16: Math.PI / 16,
  INV_FACT_3: 1 / 6,
  INV_FACT_4: 1 / 24,
  INV_FACT_5: 1 / 120,
  INV_FACT_6: 1 / 720,
  COS_TABLE: [1, 2, 3, 4].map((k) => Math.cos((k * Math.PI) / 16)),
  SIN_TABLE: [1, 2, 3, 4].map((k) => Math.sin((k * Math.PI) / 16)),
} as const;

export const pickByAbsK = (
  kk: ReadonlyNode<'f32'>,
  table: readonly ReadonlyNode<'vec2<f32>'>[],
  zero: ReadonlyNode<'vec2<f32>'>,
): ReadonlyNode<'vec2<f32>'> =>
  kk
    .eq(1.0)
    .select(
      table[0]!,
      kk
        .eq(2.0)
        .select(table[1]!, kk.eq(3.0).select(table[2]!, kk.eq(4.0).select(table[3]!, zero))),
    );
