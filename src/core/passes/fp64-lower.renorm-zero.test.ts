import { describe, it, expect } from 'bun:test';
import { fn, module, f64T, f32T, u32T, type Expr } from '../ir/index.js';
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

const renormOperand = (): Expr => {
  const m = module({
    funcs: [fn('k', { a: f64T, b: f64T }, (p) => (p.a as unknown as Method)['sub']!(p.b) as never)],
  });
  const k = fp64Lower(m).funcs.find((f) => f.name === 'k')!;
  const last = k.body[k.body.length - 1]!;
  if (last.s !== 'return' || last.expr?.op !== 'call') throw new Error('k does not return a call');
  const renormed = last.expr.args.find(
    (x): x is Extract<Expr, { op: 'call' }> =>
      x.op === 'call' && x.fn === 'df64_add' && JSON.stringify(x.args[1]).includes('bitcastF32'),
  );
  if (renormed === undefined) throw new Error('no renorm');
  return renormed.args[1]!;
};

describe('the renorm zero operand', () => {
  it('is a vec2<f32> of two opaque f32 zeros', () => {
    const e = renormOperand();
    expect(e.op).toBe('construct');
    expect<unknown>(e.op === 'construct' ? e.args : []).toEqual([opaqueZero, opaqueZero]);
  });
});
