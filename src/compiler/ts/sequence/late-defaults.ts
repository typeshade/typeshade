import type { Expr } from '../../../core/ir/nodes.js';
import type { Child } from './arguments.js';
import { isLateDefault } from './moved.js';
import { pendingIn, writesOfPending } from './pending.js';
import { writesIn, type Fn } from './writes.js';

type Late = Extract<Expr, { op: 'select' }> & {
  readonly cond: Extract<Expr, { op: 'member' }>;
};

const isLate = (e: Expr): e is Late =>
  isLateDefault(e) && e.op === 'select' && e.cond.op === 'member';

export const hasLateDefault = (children: readonly Child[]): boolean =>
  children.some((c) => isLate(c.expr));

export const withoutDefaults = (children: readonly Child[]): Child[] =>
  children.map((c) => (isLate(c.expr) ? { ...c, expr: c.expr.cond.base } : c));

export function writtenByDefaults(children: readonly Child[], fn: Fn): ReadonlySet<string> {
  const defaults = children.flatMap(({ expr }) => (isLate(expr) ? [expr.ifFalse] : []));
  return new Set([
    ...defaults.flatMap((d) => [...writesIn(d, fn)]),
    ...writesOfPending(
      defaults.flatMap((d) => pendingIn(d, fn)),
      fn,
    ),
  ]);
}

export const withDefaults = (children: readonly Child[], taken: readonly Expr[]): Child[] =>
  children.map(({ expr, live, place, keptObject, givenBack }, i) => {
    const base = taken[i]!;
    if (!isLate(expr)) {
      const isPlace = place === true || keptObject === true || givenBack !== undefined;
      return { expr: base, live: live === true, place: isPlace };
    }
    const { cond, ifTrue } = expr;
    const read = ifTrue.op === 'member' ? { ...ifTrue, base } : ifTrue;
    return { expr: { ...expr, cond: { ...cond, base }, ifTrue: read }, place: place === true };
  });
