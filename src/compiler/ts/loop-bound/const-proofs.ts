import type { Expr } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import { shiftAmountOutOfRange } from '../lit-coerce.js';
import { intElemOf, wrapInt } from '../../../core/passes/opt/expr-utils.js';
import { F32_MAX } from '../../../core/f32-max.js';
import { OUTSIDE_DOMAIN } from '../../../core/builtin-domain.js';
import { foldConstNumber } from './fold-const.js';
import { isF32Valued, foldConstComponents } from './const-components.js';

export function constShiftAmountOutOfRange(amount: Expr, scope: LoweringScope): number | undefined {
  if (amount.type.kind !== 'vec') {
    const n = foldConstNumber(amount, scope);
    return n !== undefined && shiftAmountOutOfRange(n) ? n : undefined;
  }
  const parts = foldConstComponents(amount, scope);
  if (parts === undefined || !parts.every((v) => Number.isInteger(v))) return undefined;
  const int = intElemOf(amount.type);
  return parts.map((v) => (int === undefined ? v : wrapInt(v, int))).find(shiftAmountOutOfRange);
}

export function constCallOutsideDomain(
  fn: string,
  args: readonly Expr[],
  scope: LoweringScope,
):
  { readonly index: number; readonly values: readonly number[]; readonly why: string } | undefined {
  const checked = fn === 'smoothstep' ? args.slice(0, 2) : args;
  if (!checked.every((a) => isF32Valued(a.type))) return undefined;
  const exact = checked.map((a) =>
    foldConstComponents(a, scope, undefined, undefined, undefined, true),
  );
  const steps = checked.map((a) =>
    foldConstComponents(a, scope, undefined, undefined, Math.fround, true),
  );
  if (exact.some((c) => c === undefined) || steps.some((c) => c === undefined)) return undefined;
  const width = Math.max(...exact.map((c) => c!.length));
  const at = (cs: (number[] | undefined)[], i: number): number[] =>
    cs.map((c) => c![c!.length === 1 ? 0 : i]!);
  const why = (xs: readonly number[]): string | undefined => {
    const [a, b] = xs as [number, number];
    if (!OUTSIDE_DOMAIN[fn]?.(a, b)) return undefined;
    switch (fn) {
      case 'pow':
        return a < 0
          ? `the base ${show(a)} is below 0`
          : `the base is 0 and the exponent ${show(b)} is not above 0`;
      case 'sqrt':
        return `${show(a)} is below 0`;
      case 'inverseSqrt':
      case 'log':
      case 'log2':
        return `${show(a)} is not above 0`;
      case 'acos':
      case 'asin':
        return `${show(a)} is outside [-1, 1]`;
      case 'acosh':
        return `${show(a)} is below 1`;
      case 'atanh':
        return `${show(a)} is outside (-1, 1)`;
      default:
        return `the low and the high edge are both ${show(a)}`;
    }
  };
  if (fn === 'normalize') {
    const zero = (c: number[] | undefined): boolean => c!.every((v) => v === 0);
    return zero(exact[0]) && zero(steps[0])
      ? { index: -1, values: exact[0]!, why: 'the vector is zero, which has no direction' }
      : undefined;
  }
  for (let i = 0; i < width; i++) {
    const reason = why(at(exact, i));
    if (reason !== undefined && why(at(steps, i)) !== undefined) {
      return { index: width > 1 ? i : -1, values: at(exact, i), why: reason };
    }
  }
  return undefined;
}

function show(v: number): string {
  return String(Number(v.toPrecision(6)));
}

export function constF32OutOfRange(e: Expr, scope: LoweringScope): number | undefined {
  if (!isF32Valued(e.type)) return undefined;
  const exact = foldConstComponents(e, scope, undefined, undefined, undefined, true);
  const past = (v: number): boolean => Number.isFinite(v) && Math.abs(v) > F32_MAX;
  if (exact === undefined || !exact.some(past)) return undefined;
  const steps = foldConstComponents(e, scope, undefined, undefined, Math.fround, true);
  if (steps === undefined || steps.length !== exact.length) return undefined;
  return exact.find((v, i) => past(v) && !Number.isFinite(steps[i]!));
}

function localVectorValue(e: Expr, scope: LoweringScope): Expr {
  const b = e.op === 'varref' ? scope.resolveIr(e.name) : undefined;
  return b !== undefined && b.kind === 'local' && !b.mutable && b.valueExpr !== undefined
    ? localVectorValue(b.valueExpr, scope)
    : e;
}

export function crossedClampBounds(
  low: Expr,
  high: Expr,
  scope: LoweringScope,
): { readonly index: number; readonly low: number; readonly high: number } | undefined {
  const [lowValue, highValue] = [localVectorValue(low, scope), localVectorValue(high, scope)];
  const lo = foldConstComponents(lowValue, scope);
  const hi = foldConstComponents(highValue, scope);
  if (lo === undefined || hi === undefined || lo.length !== hi.length) return undefined;
  const int = intElemOf(low.type);
  if (int !== undefined) {
    if (![...lo, ...hi].every((v) => Number.isInteger(v))) return undefined;
    const index = lo.findIndex((v, i) => wrapInt(v, int) > wrapInt(hi[i]!, int));
    return index < 0
      ? undefined
      : { index, low: wrapInt(lo[index]!, int), high: wrapInt(hi[index]!, int) };
  }
  if (!isF32Valued(low.type)) return undefined;
  const loSteps = foldConstComponents(lowValue, scope, undefined, undefined, Math.fround);
  const hiSteps = foldConstComponents(highValue, scope, undefined, undefined, Math.fround);
  if (loSteps === undefined || hiSteps === undefined) return undefined;
  const index = lo.findIndex(
    (v, i) => Math.fround(v) > Math.fround(hi[i]!) && loSteps[i]! > hiSteps[i]!,
  );
  return index < 0 ? undefined : { index, low: lo[index]!, high: hi[index]! };
}
