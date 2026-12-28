import type { Entry, Stats, Unmeasured } from './types.js';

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

function covers(listed: string, entry: string): boolean {
  const kernels = '#kernels';
  if (listed.endsWith(kernels)) return entry.startsWith(`${listed.slice(0, -kernels.length)}#`);
  return entry === listed || entry.startsWith(`${listed}:`) || entry.startsWith(`${listed}+`);
}

const reasonFor = (entry: string, unmeasured: readonly Unmeasured[]): string | undefined =>
  unmeasured.find((u) => covers(u.id, entry))?.reason;

export interface Side {
  readonly entries: readonly Entry[];
  readonly unmeasured: readonly Unmeasured[];
}

function row(
  id: string,
  before: Entry | undefined,
  after: Entry | undefined,
  lostOnBase: string | undefined,
  lostHere: string | undefined,
): Row {
  const stats = {
    ...(before?.stats === undefined ? {} : { before: before.stats }),
    ...(after?.stats === undefined ? {} : { after: after.stats }),
  };
  if (before === undefined && lostOnBase !== undefined)
    return { id, status: 'unmeasured', reason: `base: ${lostOnBase}`, ...stats };
  if (before === undefined)
    return after!.error === undefined
      ? { id, status: 'added', ...stats }
      : { id, status: 'unmeasured', reason: `this checkout: ${after!.error}` };
  if (after === undefined)
    return lostHere === undefined
      ? { id, status: 'removed', ...stats }
      : { id, status: 'broken', reason: `this checkout: ${lostHere}`, ...stats };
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

export function compare(before: Side, after: Side): Row[] {
  const base = new Map(before.entries.map((e) => [e.id, e]));
  const head = new Map(after.entries.map((e) => [e.id, e]));
  return [...new Set([...base.keys(), ...head.keys()])]
    .sort()
    .map((id) =>
      row(
        id,
        base.get(id),
        head.get(id),
        reasonFor(id, before.unmeasured),
        reasonFor(id, after.unmeasured),
      ),
    );
}
