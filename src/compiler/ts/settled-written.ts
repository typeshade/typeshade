// Implements: Rule 5.6 (docs/language-design.md; traced in reqs/).
import type { Expr } from '../../core/ir/nodes.js';
import { remembered, writtenConstant, writtenDouble } from './double-value.js';
import { logicalTypeKey as typeKey } from './optional.js';

const ofConstant = remembered((ref) => writtenConstant(ref));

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
  const value = writtenDouble(e, ofConstant);
  if (value === undefined) return undefined;
  const held = typeKey(e.type) === 'f32' ? Math.fround(value) : value;
  return Number.isFinite(held) ? { op: 'lit', type: e.type, value } : undefined;
}
