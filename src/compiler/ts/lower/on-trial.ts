import { peekingReads } from '../abstract-const.js';
import type { LoweringScope } from '../context.js';

export function withoutHoists<T>(
  scope: LoweringScope,
  lower: () => T,
  kept: (lowered: T) => boolean = () => false,
): T {
  const mark = scope.hoistMark();
  const lowered = lower();
  if (!kept(lowered)) scope.takeHoisted(mark);
  return lowered;
}

export const onTrial = <T>(scope: LoweringScope, lower: () => T): T =>
  withoutHoists(scope, () => peekingReads(lower));
