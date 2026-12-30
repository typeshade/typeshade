import type { LeafValue } from '../../core/results/leaves.js';
import { changedInput } from './changed-input.js';
import { compareRun, type Found } from './compare-run.js';
import { byLargest, larger } from './difference.js';
import type { Computed } from './file-results.js';
import { paired } from './pairs.js';
import { RUNS, UNFIT, type FileResults, type FunctionRecord, type RunRecord } from './record.js';
import { decode } from './values.js';

export interface Worst extends Found {
  readonly run: number;
}

export interface Differing {
  readonly record: FunctionRecord;
  readonly differing: number;
  readonly compared: number;
  readonly worst: Worst;
}

export interface Told {
  readonly record: FunctionRecord;
  readonly why: string;
}

export interface FileComparison {
  readonly same: readonly FunctionRecord[];
  readonly standIns: readonly FunctionRecord[];
  readonly differs: readonly Differing[];
  readonly notChecked: readonly Told[];
  readonly changed: readonly Told[];
  readonly added: readonly FunctionRecord[];
  readonly gone: readonly FunctionRecord[];
  readonly short: readonly (readonly [FunctionRecord, number])[];
}

const ALL_FAILED = 'each of its runs failed';
const ALL_NAN = 'each of its results is NaN';
const NONE_COMPARED = 'no run could be compared';
const SHARED_NAME = 'several functions have this name';

const leavesIn = (run: RunRecord): readonly LeafValue[] =>
  [...run.r, ...Object.values(run.w ?? {})].map(decode);

function dead(f: FunctionRecord): { kind: 'failed' | 'nan' | 'other'; why: string } | undefined {
  if (f.notChecked !== undefined) return { kind: 'other', why: f.notChecked };
  const ran = f.runs.filter((r): r is RunRecord => r !== null);
  if (ran.length === 0 && f.runs.length > 0) {
    const why = f.failure === undefined ? ALL_FAILED : `${ALL_FAILED}: ${f.failure}`;
    return { kind: 'failed', why };
  }
  const values = ran.flatMap(leavesIn);
  return values.length > 0 && values.every((v) => Number.isNaN(v))
    ? { kind: 'nan', why: ALL_NAN }
    : undefined;
}

export const reasonNotChecked = (f: FunctionRecord): string | undefined => dead(f)?.why;

interface Totals {
  readonly differing: number;
  readonly counted: number;
  readonly worst: Worst | undefined;
}

function totals(
  was: FunctionRecord,
  is: FunctionRecord,
  before: FileResults,
  computed: Computed,
): Totals {
  const outcomes = computed.outcomes.get(is)!;
  let differing = 0;
  let counted = 0;
  let worst: Worst | undefined;
  for (let run = 0; run < Math.min(was.runs.length, outcomes.length); run++) {
    const old = was.runs[run]!;
    if (old === null && outcomes[run] === undefined) continue;
    counted++;
    const found = compareRun(old, outcomes[run], {
      record: was,
      sameShape: was.result === is.result,
      beforeInitial: before.initial,
      isVariable: computed.isVariable,
      beforeDeclared: before.declared,
      afterDeclared: computed.record.declared,
      startOf: (label) => computed.startOf(run).get(label),
      fresh: Math.floor(run / 6) % 2 === 0,
    });
    if (found === undefined) continue;
    differing++;
    if (worst === undefined || larger(worst.difference, found.difference))
      worst = { run, ...found };
  }
  return { differing, counted, worst };
}

function changedDefaults(was: FunctionRecord, is: FunctionRecord): readonly string[] {
  const names = new Set([...Object.keys(was.defaults ?? {}), ...Object.keys(is.defaults ?? {})]);
  return [...names].filter((n) => was.defaults?.[n] !== is.defaults?.[n]);
}

const defaultsSaid = (names: readonly string[]): string =>
  `the default${names.length === 1 ? '' : 's'} of ${names.join(', ')} changed, and a run gives every argument`;

export function compareFile(before: FileResults, computed: Computed): FileComparison {
  const after = computed.record;
  const identical = (was: FunctionRecord, is: FunctionRecord): boolean => {
    if (was.notChecked !== undefined || is.notChecked !== undefined)
      return was.notChecked === is.notChecked;
    if (changedInput(was, before, is, after) !== undefined) return false;
    const { differing, counted } = totals(was, is, before, computed);
    return counted > 0 && differing === 0;
  };
  const { pairs, added, gone, ambiguous } = paired(before, after, identical);
  const same: FunctionRecord[] = [];
  const standIns: FunctionRecord[] = [];
  const differs: Differing[] = [];
  const notChecked: Told[] = ambiguous.flatMap((record) =>
    record.notChecked === undefined ? [] : [{ record, why: record.notChecked }],
  );
  const changed: Told[] = ambiguous
    .filter((record) => record.notChecked === undefined)
    .map((record) => ({ record, why: SHARED_NAME }));
  const short: [FunctionRecord, number][] = [];
  for (const [was, is] of pairs) {
    const unrun = was.notChecked ?? (is.notChecked === UNFIT ? undefined : is.notChecked);
    if (unrun !== undefined) {
      notChecked.push({ record: is, why: unrun });
      continue;
    }
    const why = changedInput(was, before, is, after) ?? is.notChecked;
    if (why !== undefined) {
      changed.push({ record: is, why });
      continue;
    }
    const [left, right] = [dead(was), dead(is)];
    if (left !== undefined && right !== undefined && left.kind === right.kind) {
      notChecked.push({ record: is, why: right.why });
      continue;
    }
    const { differing, counted, worst } = totals(was, is, before, computed);
    if (counted === 0) {
      notChecked.push({ record: is, why: NONE_COMPARED });
      continue;
    }
    if (counted < RUNS) short.push([is, counted]);
    const defaults = changedDefaults(was, is);
    if (worst !== undefined) differs.push({ record: is, differing, compared: counted, worst });
    else if (defaults.length > 0) notChecked.push({ record: is, why: defaultsSaid(defaults) });
    else (was.standIns === true || is.standIns === true ? standIns : same).push(is);
  }
  differs.sort((a, b) => byLargest(a.worst.difference, b.worst.difference));
  return { same, standIns, differs, notChecked, changed, added, gone, short };
}
