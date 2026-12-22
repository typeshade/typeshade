import { LARGEST_WHOLE_POWER } from '../../fp64/df64-lib/derived-scalar.js';
import type { Expr } from '../../ir/nodes.js';
import { f64T, isVec64 } from '../../ir/types.js';
import type { LowerCtx, Walk } from './context.js';
import { vecOperand } from './lanes.js';
import { mapType } from './mapping.js';
import { literalValue } from './literals.js';
import { callHelper, pairOperand } from './pair.js';

type Call = Extract<Expr, { op: 'call' }>;

function sameLiteral(x: Expr): number | undefined {
  if (x.op !== 'construct') return literalValue(x);
  const [first, ...others] = x.args.map(literalValue);
  return others.every((value) => value === first) ? first : undefined;
}

export function powerOfLiteral(e: Call, ctx: LowerCtx, walk: Walk): Expr | undefined {
  const [base, exponent] = e.args as [Expr, Expr];
  const power = sameLiteral(exponent);
  if (power === undefined || power === 0) return undefined;
  const size = Math.abs(power);
  const root = size === 0.5;
  if (!root && !(Number.isInteger(power) && size <= LARGEST_WHOLE_POWER)) return undefined;
  const width = isVec64(e.type) ? e.type.n : undefined;
  const type = mapType(e.type);
  const helper = (name: string, args: Expr[]): Expr =>
    callHelper(ctx, `df64_${width === undefined ? '' : `v${width}_`}${name}`, type, args);
  const operand = (x: Expr): Expr =>
    width === undefined ? pairOperand(x, walk) : vecOperand(x, width, ctx, walk);
  if (root) return helper(power > 0 ? 'sqrt' : 'inverseSqrt', [operand(base)]);
  const one: Expr = { op: 'lit', type: f64T, value: 1 };
  const whole = power > 0 ? operand(base) : helper('div', [operand(one), operand(base)]);
  if (size === 1) return whole;
  return helper(size === 2 ? 'sqr' : `pow${size}`, [whole]);
}
