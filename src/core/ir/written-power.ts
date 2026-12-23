import type { Expr } from './nodes.js';

type Call = Extract<Expr, { op: 'call' }>;
type IntegerPower = Call & { readonly integerExponent: number };

export function withIntegerExponent(call: Call, n: number | undefined): Call {
  if (call.fn !== 'pow' || n === undefined || !Number.isInteger(n)) return call;
  const power: IntegerPower = { ...call, integerExponent: n };
  return power;
}

export function integerExponentOf(e: Expr): number | undefined {
  if (e.op !== 'call' || e.fn !== 'pow' || !('integerExponent' in e)) return undefined;
  return (e as IntegerPower).integerExponent;
}
