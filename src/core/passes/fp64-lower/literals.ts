import type { Expr } from '../../ir/nodes.js';
import { isF64 } from '../../ir/types.js';

export function literalValue(x: Expr): number | undefined {
  if (x.op === 'call' && x.fn === 'f64' && x.args.length === 1) return literalValue(x.args[0]!);
  if (x.op === 'unop') {
    const value = literalValue(x.a);
    return value && -value;
  }
  if (x.op !== 'lit' || typeof x.value !== 'number') return undefined;
  return isF64(x.type) || (x.type.kind === 'scalar' && x.type.scalar === 'f32')
    ? x.value
    : undefined;
}

function powerOfTwo(value: number | undefined): number | undefined {
  const size = Math.abs(value ?? 0);
  const isNormal = size >= 2 ** -126 && size <= 2 ** 127;
  return isNormal && 2 ** Math.round(Math.log2(size)) === size ? value : undefined;
}

export interface ExactScale {
  readonly of: Expr;
  readonly by: number;
}

export function exactScaleOf(e: Extract<Expr, { op: 'binop' }>): ExactScale | undefined {
  if (e.bop !== '*' && e.bop !== '/') return undefined;
  const right = literalValue(e.b);
  const by = powerOfTwo(right && (e.bop === '/' ? 1 / right : right));
  if (by !== undefined) return { of: e.a, by };
  const left = e.bop === '*' ? powerOfTwo(literalValue(e.a)) : undefined;
  return left === undefined ? undefined : { of: e.b, by: left };
}
