import { describe, it, expect } from 'bun:test';
import {
  fn,
  mat2f64T,
  module,
  f64T,
  f32T,
  u32T,
  vec3f64T,
  type Expr,
  type ShaderType,
} from '../ir/index.js';
import { eachExpr, eachStmtExpr } from '../ir/visit.js';
import { fp64Lower } from './fp64-lower.js';

type Method = Record<string, (x: unknown) => unknown>;

const opaqueZero = {
  op: 'call',
  type: f32T,
  fn: 'bitcastF32',
  args: [
    {
      op: 'call',
      type: u32T,
      fn: 'bitcastU32',
      args: [{ op: 'lit', type: f32T, value: 0 }],
    },
  ],
};

const differenceOf = (type: ShaderType) =>
  fp64Lower(
    module({
      funcs: [
        fn('k', { a: type, b: type }, (p) => (p.a as unknown as Method)['sub']!(p.b) as never),
      ],
    }),
  ).funcs;

const zerosAddedBy = (type: ShaderType, helper: string): readonly Expr[] => {
  const settle = differenceOf(type).find((f) => f.name === helper);
  if (settle === undefined) throw new Error(`no ${helper}`);
  const zeros: Expr[] = [];
  for (const s of settle.body)
    eachStmtExpr(s, (e) =>
      eachExpr(e, (x) => {
        if (x.op === 'call' && x.fn.endsWith('addInRange') && x.args[1]!.op === 'construct')
          zeros.push(...x.args[1]!.args);
      }),
    );
  return zeros;
};

describe('the zero that a loaded pair is added to before an operation that cancels', () => {
  it('is a vec2<f32> of two opaque f32 zeros', () => {
    expect<unknown>(zerosAddedBy(f64T, 'df64_settle')).toEqual([opaqueZero, opaqueZero]);
  });

  it.each([
    ['a vector', vec3f64T, 'df64_v3_settle', 3],
    ['a column of a matrix', mat2f64T, 'df64_v2_settle', 2],
  ] as const)('is two planes of opaque f32 zeros for %s', (_what, type, helper, n) => {
    const plane = { op: 'construct', type: { kind: 'vec', n, elem: 'f32' }, args: [opaqueZero] };
    expect<unknown>(zerosAddedBy(type, helper)).toEqual([plane, plane]);
  });
});
