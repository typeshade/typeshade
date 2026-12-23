import type { Expr } from '../../../ir/nodes.js';
import type { ShaderType } from '../../../ir/types.js';
import { holdsF64 } from '../../fp64-lower/usage.js';
import { intElemOf } from '../../opt/expr-utils/int-fold.js';
import { shown } from '../refusal.js';
import { isDiffType } from '../tangent-types.js';
import { asBits, joined, mapped, partsOf, whole, withBits, type Flow, type Loss } from './flow.js';

type Call = Extract<Expr, { op: 'call' }>;
type Binop = Extract<Expr, { op: 'binop' }>;
type ConstantOf = (e: Expr) => number | undefined;

const EVERY_BIT = -1;
const F32_MANTISSA = 0x7fffff;
const F16_MANTISSA = 0x3ff;
const LANEWISE = new Set(['~', 'i32', 'u32', 'min', 'max', 'clamp', 'select', 'atomicLoad']);

export const holdsInteger = (t: ShaderType): boolean =>
  intElemOf(t) !== undefined || t.kind === 'atomic';

export const inInteger = (flow: Flow): Flow =>
  mapped(flow, (leaf) => (typeof leaf === 'object' && leaf.bits !== undefined ? leaf : 'none'));

export const mixedBits = (flow: Flow): Flow => withBits(flow, () => EVERY_BIT);

const carriedUp = (bits: number): number => -(bits & -bits);

export function bitsOfBinop(e: Binop, a: Flow, b: Flow, constantOf: ConstantOf): Flow {
  const both = joined(a, b);
  const [left, right] = [constantOf(e.a), constantOf(e.b)];
  switch (e.bop) {
    case '&':
      return withBits(both, (bits) => bits & (left ?? EVERY_BIT) & (right ?? EVERY_BIT));
    case '|':
      return withBits(both, (bits) => bits & ~(left ?? 0) & ~(right ?? 0));
    case '^':
      return both;
    case '+':
    case '-':
    case '*':
      return withBits(both, carriedUp);
    case '<<':
      return right === undefined ? mixedBits(both) : withBits(both, (bits) => bits << right);
    case '>>':
      if (right === undefined) return mixedBits(both);
      return withBits(both, (bits) =>
        intElemOf(e.type) === 'u32' ? bits >>> right : bits >> right,
      );
    default:
      return mixedBits(both);
  }
}

export const negatedBits = (flow: Flow): Flow => withBits(flow, carriedUp);

function extracted(e: Call, flow: Flow, constantOf: ConstantOf): Flow {
  const [at, count] = [constantOf(e.args[1]!), constantOf(e.args[2]!)];
  if (at === undefined || count === undefined || count < 1 || at + count > 32)
    return mixedBits(flow);
  return withBits(flow, (bits) => {
    const top = bits << (32 - at - count);
    return intElemOf(e.type) === 'u32' ? top >>> (32 - count) : top >> (32 - count);
  });
}

export function bitsOfCall(
  e: Call,
  args: readonly Flow[],
  lossOf: (reader: string) => Loss,
  constantOf: ConstantOf,
): Flow {
  if (e.fn.startsWith('bitcast'))
    return asBits(args[0]!, lossOf(`bitcast<${shown(e.type)}>`), F32_MANTISSA);
  if (e.fn === 'pack2x16float')
    return partsOf(args[0]!, 2)
      .map((lane, i) => asBits(lane, lossOf(e.fn), F16_MANTISSA << (16 * i)))
      .reduce(joined);
  const given = args.map((flow, i) => {
    const { type } = e.args[i]!;
    return isDiffType(type) || holdsF64(type) ? 'none' : inInteger(flow);
  });
  if (LANEWISE.has(e.fn)) return given.reduce(joined, 'none');
  if (e.fn === 'extractBits') return extracted(e, given.reduce(joined, 'none'), constantOf);
  return mixedBits(whole(given));
}
