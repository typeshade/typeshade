// Verifies: Rule 7.4 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'vitest';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { f32T, i32T, u32T } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import { foldShiftAmount } from './shift-amount-fold.js';

const scopeOf = (module: 'constant' | 'variable' | undefined): LoweringScope =>
  ({ moduleScopeKind: () => module, resolveIr: () => undefined }) as unknown as LoweringScope;

const lit = (value: number, type: ShaderType = u32T): Expr => ({ op: 'lit', type, value });

describe('foldShiftAmount', () => {
  it('leaves an amount in 0 to 31 as it is', () => {
    const amount = lit(31);
    expect(foldShiftAmount(amount, scopeOf(undefined))).toBe(amount);
  });

  it('folds a scalar amount to amount & 31, a negative amount included', () => {
    expect(foldShiftAmount(lit(32), scopeOf(undefined))).toEqual(lit(0));
    expect(foldShiftAmount(lit(40), scopeOf(undefined))).toEqual(lit(8));
    expect(foldShiftAmount(lit(-1, i32T), scopeOf(undefined))).toEqual(lit(31, i32T));
    expect(foldShiftAmount(lit(-1, f32T), scopeOf(undefined))).toEqual(lit(31, f32T));
  });

  it('folds a vector amount component by component', () => {
    const amount: Expr = {
      op: 'construct',
      type: { kind: 'vec', n: 2, elem: 'u32' },
      args: [lit(32), lit(1)],
    };
    expect(foldShiftAmount(amount, scopeOf(undefined))).toEqual({
      ...amount,
      args: [lit(0), lit(1)],
    });
  });

  it('leaves an amount that is not a whole number, and an amount at module scope', () => {
    const fraction = lit(32.5, f32T);
    expect(foldShiftAmount(fraction, scopeOf(undefined))).toBe(fraction);
    const amount = lit(32);
    expect(foldShiftAmount(amount, scopeOf('constant'))).toBe(amount);
    expect(foldShiftAmount(amount, scopeOf('variable'))).toBe(amount);
  });
});
