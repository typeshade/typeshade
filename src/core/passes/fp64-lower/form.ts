import type { Expr } from '../../ir/nodes.js';
import { isVec64, vec2fT, type ShaderType } from '../../ir/types.js';
import type { LowerCtx, Walk } from './context.js';
import { vecOperand } from './lanes.js';
import { vec64StructT } from './mapping.js';
import { pairOperand } from './pair.js';
import { scaledPair, scaledVector, type InfinityReadBy } from './scale.js';

export interface Form {
  readonly prefix: string;
  readonly type: ShaderType;
  readonly words: (x: Expr, walk: Walk) => Expr;
  readonly scaled: (words: Expr, by: number, read: InfinityReadBy) => Expr;
}

export function formOf(t: ShaderType, ctx: LowerCtx): Form {
  if (!isVec64(t))
    return {
      prefix: 'df64_',
      type: vec2fT,
      words: pairOperand,
      scaled: (words, by, read) => scaledPair(words, by, read, ctx),
    };
  const { n } = t;
  return {
    prefix: `df64_v${n}_`,
    type: vec64StructT(n),
    words: (x, walk) => vecOperand(x, n, ctx, walk),
    scaled: (words, by, read) => scaledVector(words, n, by, read, ctx),
  };
}
