import type { Expr } from '../../ir/nodes.js';
import { f64T, isVec64 } from '../../ir/types.js';
import type { LowerCtx, Walk } from './context.js';
import { vecOperand } from './lanes.js';
import { mapType } from './mapping.js';
import { literalPowerOf } from './literals.js';
import { callHelper, operandWalk, pairOperand } from './pair.js';

type Call = Extract<Expr, { op: 'call' }>;

export function powerOfLiteral(e: Call, ctx: LowerCtx, walk: Walk): Expr | undefined {
  const power = literalPowerOf(e);
  if (power === undefined) return undefined;
  const width = isVec64(e.type) ? e.type.n : undefined;
  const type = mapType(e.type);
  const helper = (name: string, args: Expr[]): Expr =>
    callHelper(ctx, `df64_${width === undefined ? '' : `v${width}_`}${name}`, type, args);
  const words = operandWalk(e, ctx, walk);
  const operand = (x: Expr): Expr =>
    width === undefined ? pairOperand(x, words) : vecOperand(x, width, ctx, words);
  const base = operand(e.args[0]!);
  const size = Math.abs(power);
  if (size === 0.5) return helper(power > 0 ? 'sqrt' : 'inverseSqrt', [base]);
  const one: Expr = { op: 'lit', type: f64T, value: 1 };
  const whole = power > 0 ? base : helper('div', [operand(one), base]);
  if (size === 1) return whole;
  return helper(size === 2 ? 'sqr' : `pow${size}`, [whole]);
}
