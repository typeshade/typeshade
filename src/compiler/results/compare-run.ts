import { ABSENT, type Leaf, type LeafValue } from '../../core/results/leaves.js';
import { rootOf } from './linked-names.js';
import type { Outcome } from '../../core/results/run-function.js';
import { differenceOf, larger, scaleOf, type Difference } from './difference.js';
import type { FunctionRecord, RunRecord } from './record.js';
import { decode, type Encoded } from './values.js';

export type Part = ReadonlyMap<string, LeafValue>;

export interface Found {
  readonly label: string;
  readonly difference: Difference;
  readonly before: Part;
  readonly after: Part;
  readonly failed?: 'before' | 'after';
  readonly undeclared?: 'before' | 'after';
  readonly reshaped?: true;
}

export interface Sides {
  readonly record: FunctionRecord;
  readonly sameShape: boolean;
  readonly beforeInitial: Readonly<Record<string, Encoded>>;
  readonly isVariable: (label: string) => boolean;
  readonly beforeDeclared: Readonly<Record<string, string>>;
  readonly afterDeclared: Readonly<Record<string, string>>;
  readonly startOf: (label: string) => Leaf | undefined;
  readonly fresh: boolean;
}

export function returnedIn(record: FunctionRecord, run: RunRecord): Part {
  const labels = run.l ?? record.labels;
  return new Map(run.r.map((v, i) => [`return${labels[i] ?? `#${String(i)}`}`, decode(v)]));
}

function byGroup(labels: readonly string[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const label of labels) {
    const group = label.slice(0, label.lastIndexOf('['));
    const at = out.get(group);
    if (at === undefined) out.set(group, [label]);
    else at.push(label);
  }
  return out;
}

export function compareRun(
  before: RunRecord | null,
  after: Outcome | undefined,
  sides: Sides,
): Found | undefined {
  if (before === null && after === undefined) return undefined;
  const empty: Part = new Map();
  if (before === null || after === undefined)
    return {
      difference: { kind: 'other' },
      label: 'return',
      before: empty,
      after: empty,
      failed: before === null ? 'before' : 'after',
    };
  let found: { difference: Difference; label: string } | undefined;
  const see = (label: string, difference: Difference | undefined): void => {
    if (difference !== undefined && (found === undefined || larger(found.difference, difference)))
      found = { difference, label };
  };
  const was = returnedIn(sides.record, before);
  const is = new Map(after.returned.map((l) => [l.label, l]));
  if ((before.d === 1) !== after.discarded) see('discard', { kind: 'other' });
  else if (!sides.sameShape) see('return', { kind: 'other' });
  else {
    const members = byGroup([...is.keys()]);
    const groups = new Map<string, number>();
    const scaleOfGroup = (group: string): number => {
      let scale = groups.get(group);
      if (scale === undefined) {
        scale = scaleOf((members.get(group) ?? []).map((label) => was.get(label)));
        groups.set(group, scale);
      }
      return scale;
    };
    for (const label of new Set([...was.keys(), ...is.keys()])) {
      const old = was.get(label);
      const now = is.get(label);
      if (Object.is(old, now?.value)) continue;
      const scale = now?.group === undefined ? scaleOf([old]) : scaleOfGroup(now.group);
      see('return', differenceOf(old, now?.value, now?.float ?? false, scale));
    }
  }
  const stored = before.w ?? {};
  const written = after.written;
  const startNow = (label: string): Leaf | undefined =>
    after.initial(label) ?? sides.startOf(label);
  const undeclared = (declared: Readonly<Record<string, string>>, label: string): boolean =>
    !label.startsWith('param:') && !Object.hasOwn(declared, rootOf(label));
  const oldValue = (label: string): LeafValue => {
    if (undeclared(sides.beforeDeclared, label)) return undefined;
    if (Object.hasOwn(stored, label)) return decode(stored[label]!);
    if (sides.fresh && sides.isVariable(label)) {
      const initial = sides.beforeInitial;
      return Object.hasOwn(initial, label) ? decode(initial[label]!) : undefined;
    }
    return startNow(label)?.value;
  };
  const newValue = (label: string): LeafValue =>
    undeclared(sides.afterDeclared, label)
      ? undefined
      : (written.get(label) ?? startNow(label))?.value;
  const scales = new Map<string, number>();
  let storedByGroup: Map<string, string[]> | undefined;
  const groupScale = (group: string): number => {
    let scale = scales.get(group);
    if (scale === undefined) {
      storedByGroup ??= byGroup(Object.keys(stored));
      const labels = [
        ...after.initialGroup(group).map((l) => l.label),
        ...(storedByGroup.get(group) ?? []),
      ];
      scale = scaleOf(labels.map(oldValue));
      scales.set(group, scale);
    }
    return scale;
  };
  for (const label of new Set([...Object.keys(stored), ...written.keys()])) {
    const leaf = written.get(label) ?? startNow(label);
    const old = oldValue(label);
    const now = newValue(label);
    if (Object.is(old, now)) continue;
    const scale = leaf?.group === undefined ? scaleOf([old]) : groupScale(leaf.group);
    see(label, differenceOf(old, now, leaf?.float ?? false, scale));
  }
  if (found === undefined) return undefined;
  if (found.label === 'return')
    return {
      ...found,
      ...(sides.sameShape ? {} : { reshaped: true as const }),
      before: was,
      after: new Map([...is].map(([k, l]) => [k, l.value])),
    };
  const base = found.label.endsWith(ABSENT) ? found.label.slice(0, -ABSENT.length) : found.label;
  const flag = `${base}${ABSENT}`;
  const side = (value: (l: string) => LeafValue, wrote: (l: string) => boolean): Part =>
    new Map([
      [base, !wrote(base) && wrote(flag) ? undefined : value(base)],
      [flag, value(flag)],
    ]);
  const lacks = undeclared(sides.beforeDeclared, base)
    ? 'before'
    : undeclared(sides.afterDeclared, base)
      ? 'after'
      : undefined;
  return {
    ...found,
    ...(lacks === undefined ? {} : { undeclared: lacks }),
    before: side(oldValue, (l) => Object.hasOwn(stored, l)),
    after: side(newValue, (l) => written.has(l)),
  };
}
