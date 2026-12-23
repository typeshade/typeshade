import type { Expr, Stmt } from '../../../ir/index.js';
import { refsLocal } from '../expr-utils.js';
import { countsByOneTowards } from '../unroll/trip-count.js';

type If = Extract<Stmt, { s: 'if' }>;
type For = Extract<Stmt, { s: 'for' }>;
type Switch = Extract<Stmt, { s: 'switch' }>;
type Discardable = (e: Expr) => boolean;

function withoutEmptyArms(s: If, discardable: Discardable): If | undefined {
  const elseBody = s.elseBody?.length === 0 ? undefined : s.elseBody;
  if (elseBody !== undefined) return s;
  const arms = [...s.arms];
  while (arms.length > 0) {
    const last = arms.at(-1)!;
    if (last.body.length > 0 || !discardable(last.cond)) break;
    arms.pop();
  }
  return arms.length === 0 ? undefined : { ...s, arms, elseBody };
}

function surelyEnds(s: For, discardable: Discardable): boolean {
  if (s.init.s !== 'var' || s.init.init === undefined || !discardable(s.init.init)) return false;
  const bound = countsByOneTowards(s);
  return bound !== undefined && discardable(bound) && !refsLocal(bound, new Set([s.init.name]));
}

const holdsNothing = (s: Switch): boolean =>
  s.cases.every((c) => c.body.length === 0) && (s.defaultBody ?? []).length === 0;

export function withoutEmptyControl(s: Stmt, discardable: Discardable): Stmt | undefined {
  if (s.s === 'if') return withoutEmptyArms(s, discardable);
  if (s.s === 'for') return s.body.length === 0 && surelyEnds(s, discardable) ? undefined : s;
  if (s.s === 'switch') return holdsNothing(s) && discardable(s.scrut) ? undefined : s;
  return s;
}
