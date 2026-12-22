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

export function exactScale(x: Expr, divide: boolean): number | undefined {
  const c = literalValue(x);
  if (c === undefined) return undefined;
  const s = divide ? 1 / c : c;
  const m = Math.abs(s);
  if (!(m >= 2 ** -126 && m <= 2 ** 127)) return undefined;
  return 2 ** Math.round(Math.log2(m)) === m ? s : undefined;
}
