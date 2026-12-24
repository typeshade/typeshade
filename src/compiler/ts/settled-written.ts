// Implements: Rule 5.6 (docs/language-design.md; traced in reqs/).
import type { Expr } from '../../core/ir/nodes.js';
import { fitsF32Range, remembered, writtenConstant, writtenDouble } from './double-value.js';

const ofConstant = remembered((ref) => writtenConstant(ref));

export const writtenNumber = (e: Expr): number | undefined => writtenDouble(e, ofConstant);

const calls = new WeakMap<Expr, boolean>();

export function holdsCall(e: Expr): boolean {
  const known = calls.get(e);
  if (known !== undefined) return known;
  const holds =
    e.op === 'call' ||
    (e.op === 'unop' && holdsCall(e.a)) ||
    (e.op === 'binop' && (holdsCall(e.a) || holdsCall(e.b)));
  calls.set(e, holds);
  return holds;
}

export function settledWritten(e: Expr): Expr | undefined {
  if (e.op !== 'binop' && !holdsCall(e)) return undefined;
  const value = writtenNumber(e);
  return value !== undefined && fitsF32Range(value)
    ? { op: 'lit', type: e.type, value }
    : undefined;
}
