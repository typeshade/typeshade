import type { Entry, Stats } from './types.js';

export const IGNORE_RATIO = 0.01;
export const REGRESSION_RATIO = 0.05;
export const REGRESSION_INSTRUCTIONS = 16;

export type Status =
  | 'regression'
  | 'grew'
  | 'shrank'
  | 'same'
  | 'source changed'
  | 'added'
  | 'removed'
  | 'unmeasured'
  | 'broken';

export interface Row {
  readonly id: string;
  readonly status: Status;
  readonly before?: Stats;
  readonly after?: Stats;
  readonly reason?: string;
}

export function changed(before: number, after: number): boolean {
  return before === 0 ? after !== 0 : Math.abs(after - before) / before >= IGNORE_RATIO;
}

export function judge(before: Stats, after: Stats): 'regression' | 'grew' | 'shrank' | 'same' {
  const delta = after.instructions - before.instructions;
  if (delta >= REGRESSION_INSTRUCTIONS && delta > before.instructions * REGRESSION_RATIO)
    return 'regression';
  if (!changed(before.instructions, after.instructions)) return 'same';
  return delta > 0 ? 'grew' : 'shrank';
}

function row(id: string, before: Entry | undefined, after: Entry | undefined): Row {
  const stats = {
    ...(before?.stats === undefined ? {} : { before: before.stats }),
    ...(after?.stats === undefined ? {} : { after: after.stats }),
  };
  if (before === undefined)
    return after!.error === undefined
      ? { id, status: 'added', ...stats }
      : { id, status: 'unmeasured', reason: `this checkout: ${after!.error}` };
  if (after === undefined) return { id, status: 'removed', ...stats };
  const reasons = [
    ...(before.error === undefined ? [] : [`base: ${before.error}`]),
    ...(after.error === undefined ? [] : [`this checkout: ${after.error}`]),
  ];
  if (before.error === undefined && after.error !== undefined)
    return { id, status: 'broken', reason: reasons.join('; '), ...stats };
  if (reasons.length > 0) return { id, status: 'unmeasured', reason: reasons.join('; '), ...stats };
  if (before.source !== after.source) return { id, status: 'source changed', ...stats };
  return { id, status: judge(before.stats!, after.stats!), ...stats };
}

export function compare(before: readonly Entry[], after: readonly Entry[]): Row[] {
  const base = new Map(before.map((e) => [e.id, e]));
  const head = new Map(after.map((e) => [e.id, e]));
  return [...new Set([...base.keys(), ...head.keys()])]
    .sort()
    .map((id) => row(id, base.get(id), head.get(id)));
}
