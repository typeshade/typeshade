import type { Expr } from '../../ir/nodes.js';
import { DISCARD_EFFECT, SYNC_WRITE, exprHasEffect } from '../effects.js';
import { effectNames, type Effects } from './operands.js';

export function runsAhead(
  arm: Expr,
  { effects, isCollective }: { effects: Effects; isCollective: (e: Expr) => boolean },
  isTooDeep: boolean,
): boolean {
  const names = effectNames(arm, effects);
  if ([...names].some((name) => name !== SYNC_WRITE && name !== DISCARD_EFFECT)) return false;
  if (isCollective(arm)) return true;
  if (names.has(DISCARD_EFFECT)) return false;
  return isTooDeep || exprHasEffect(arm, effects.writes);
}
