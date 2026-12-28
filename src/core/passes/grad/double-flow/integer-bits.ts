import { integerCastOf } from '../../../ir/cast-of.js';
import type { Expr } from '../../../ir/nodes.js';
import type { ShaderType } from '../../../ir/types.js';
import { holdsF64 } from '../../fp64-lower/usage.js';
import { intElemOf } from '../../opt/expr-utils/int-fold.js';
import { shown } from '../refusal.js';
import { isDiffType } from '../tangent-types.js';
import {
  EVERY_BIT,
  asBits,
  joined,
  mapped,
  partsOf,
  whole,
  withBits,
  type Flow,
  type Loss,
} from './flow.js';

type Call = Extract<Expr, { op: 'call' }>;
type Binop = Extract<Expr, { op: 'binop' }>;
type ConstantOf = (e: Expr) => number | undefined;

const F32_MANTISSA = 0x7fffff;
const F16_MANTISSA = 0x3ff;

export const holdsInteger = (t: ShaderType): boolean =>
  intElemOf(t) !== undefined || t.kind === 'atomic';

export const inInteger = (flow: Flow): Flow =>
  mapped(flow, (leaf) => (typeof leaf === 'object' && leaf.bits !== undefined ? leaf : 'none'));

export const mixedBits = (flow: Flow): Flow => withBits(flow, () => EVERY_BIT);

export const stepOf = (flow: Flow): Flow => mixedBits(inInteger(flow));

export function bitsOfBinop(e: Binop, a: Flow, b: Flow, constantOf: ConstantOf): Flow {
  const both = joined(a, b);
  const right = constantOf(e.b);
  const by = right ?? constantOf(e.a);
  if (e.bop === '&' && by !== undefined) return withBits(both, (bits) => bits & by);
  if (e.bop === '|' && by !== undefined) return withBits(both, (bits) => bits & ~by);
  if (e.bop === '^' && by !== undefined) return both;
  if (e.bop === '<<' && right !== undefined) return withBits(both, (bits) => bits << right);
  if (e.bop === '>>' && right !== undefined)
    return withBits(both, (bits) => (intElemOf(e.type) === 'u32' ? bits >>> right : bits >> right));
  return mixedBits(both);
}

export function bitsOfCall(e: Call, args: readonly Flow[], lossOf: (reader: string) => Loss): Flow {
  if (e.fn.startsWith('bitcast'))
    return asBits(args[0]!, lossOf(`bitcast<${shown(e.type)}>`), F32_MANTISSA);
  if (e.fn === 'pack2x16float')
    return partsOf(args[0]!, 2)
      .map((lane, i) => asBits(lane, lossOf(e.fn), F16_MANTISSA << (16 * i)))
      .reduce(joined);
  if (e.fn === 'arrayLength') return 'none';
  const given = args.map((flow, i) => {
    const { type } = e.args[i]!;
    if (e.fn.startsWith('texture') && holdsInteger(type)) return 'none';
    return isDiffType(type) || holdsF64(type) ? stepOf(flow) : inInteger(flow);
  });
  if (e.fn === '~' || integerCastOf(e) !== undefined) return given[0]!;
  return mixedBits(whole(given));
}
