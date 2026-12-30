import type { Place } from '../../core/explain/count.js';
import { operationCells } from './text-cells.js';
import type {
  EntryRecord,
  FileRecord,
  FunctionRow,
  LoopRow,
  TargetRecord,
  TargetTable,
} from './report.js';

export interface Change<T> {
  readonly before: T | undefined;
  readonly after: T | undefined;
}

export interface LoopChange extends Change<LoopRow> {
  readonly owner: string;
}

export interface TableChange {
  readonly before: TargetTable;
  readonly after: TargetTable;
  readonly functions: readonly Change<FunctionRow>[];
  readonly loops: readonly LoopChange[];
}

type KeyOf<T> = (row: T) => string;
type KeyIfKnown<T> = (row: T) => string | undefined;

function grouped<T>(rows: readonly T[], keyOf: KeyIfKnown<T>): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    if (key === undefined) continue;
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [row]);
    else group.push(row);
  }
  return groups;
}

const byLine = (a: Place, b: Place): number => a.line - b.line;
const oneOfEach = (before: readonly unknown[], after: readonly unknown[]): boolean =>
  before.length === 1 && after.length === 1;

interface PairingSteps<T> {
  readonly equalWhen: readonly KeyOf<T>[];
  readonly onlyOneWith: readonly KeyIfKnown<T>[];
}

export function pairsOf<T extends Place>(
  before: readonly T[],
  after: readonly T[],
  { equalWhen, onlyOneWith }: PairingSteps<T>,
): readonly Change<T>[] {
  const pairs: Change<T>[] = [];
  let b = [...before].sort(byLine);
  let a = [...after].sort(byLine);
  const step = (keyOf: KeyIfKnown<T>, canPair: typeof oneOfEach): void => {
    const inAfter = grouped(a, keyOf);
    const paired = new Set<T>();
    for (const [key, rows] of grouped(b, keyOf)) {
      const others = inAfter.get(key) ?? [];
      if (!canPair(rows, others)) continue;
      for (let i = 0; i < Math.min(rows.length, others.length); i++) {
        pairs.push({ before: rows[i], after: others[i] });
        paired.add(rows[i]!).add(others[i]!);
      }
    }
    b = b.filter((row) => !paired.has(row));
    a = a.filter((row) => !paired.has(row));
  };
  for (const keyOf of equalWhen) step(keyOf, () => true);
  for (const keyOf of onlyOneWith) step(keyOf, oneOfEach);
  return [
    ...pairs,
    ...b.map((row) => ({ before: row, after: undefined })),
    ...a.map((row) => ({ before: undefined, after: row })),
  ];
}

const everyKey = <T>(b: ReadonlyMap<string, T>, a: ReadonlyMap<string, T>): readonly string[] => [
  ...new Set([...a.keys(), ...b.keys()]),
];

function fromHome(home: string, { file }: Place): string {
  const [from, to] = [home.split('/').slice(0, -1), file.split('/')];
  let same = 0;
  while (same < from.length && same < to.length - 1 && from[same] === to[same]) same++;
  return file === home ? '' : [...from.slice(same).map(() => '..'), ...to.slice(same)].join('/');
}

export const nameWithoutLine = (name: string): string =>
  name.replace(/\((arrow function|function|class), line \d+\)/g, '($1)');

const operationsKey = (f: FunctionRow): string =>
  JSON.stringify([operationCells(f.operations), f.characters]);
const FUNCTION_STEPS: PairingSteps<FunctionRow> = {
  equalWhen: [(f) => `${String(f.atMostInOneRun)} ${operationsKey(f)}`],
  onlyOneWith: [operationsKey, () => ''],
};

const bodyKey = (l: LoopRow): string =>
  JSON.stringify([l.depth, operationCells(l.operationsInOneTurn), l.form, l.copies]);
const LOOP_STEPS: PairingSteps<LoopRow> = {
  equalWhen: [
    (l) => `${String(l.atMostInOneRun)} ${String(l.turns)} ${bodyKey(l)}`,
    (l) => `${String(l.turns)} ${bodyKey(l)}`,
  ],
  onlyOneWith: [
    (l) => (l.turns === null ? undefined : `${String(l.depth)} ${String(l.turns)}`),
    bodyKey,
    (l) => String(l.depth),
  ],
};

export function compareTables(
  before: TargetTable,
  after: TargetTable,
  homes: { readonly before: string; readonly after: string },
): TableChange {
  const functionsIn = (t: TargetTable, home: string) =>
    grouped(t.functions, (f) => `${nameWithoutLine(f.name)}\0${fromHome(home, f)}`);
  const b = functionsIn(before, homes.before);
  const a = functionsIn(after, homes.after);
  const functions = everyKey(b, a).flatMap((key) =>
    pairsOf(b.get(key) ?? [], a.get(key) ?? [], FUNCTION_STEPS),
  );
  const loopsOf = (t: TargetTable, id: number | null | undefined): readonly LoopRow[] =>
    t.loops.filter((l) => l.inFunction === id);
  const holders = [
    ...functions.map((f) => ({
      name: (f.after ?? f.before)!.name,
      before: f.before?.id,
      after: f.after?.id,
    })),
    { name: '', before: null, after: null },
  ];
  return {
    before,
    after,
    functions,
    loops: holders.flatMap((h) =>
      pairsOf(loopsOf(before, h.before), loopsOf(after, h.after), LOOP_STEPS).map((pair) => ({
        owner: h.name,
        ...pair,
      })),
    ),
  };
}

export const isTable = (t: TargetRecord): t is TargetTable => 'loops' in t;

export function entryPairs(before: FileRecord, after: FileRecord): readonly Change<EntryRecord>[] {
  const keyIn = (home: string) => (e: EntryRecord) => `${e.name}\0${e.stage}\0${fromHome(home, e)}`;
  const b = grouped(before.entries, keyIn(before.file));
  const a = grouped(after.entries, keyIn(after.file));
  return everyKey(b, a).flatMap((key) =>
    pairsOf(b.get(key) ?? [], a.get(key) ?? [], { equalWhen: [() => key], onlyOneWith: [] }),
  );
}

export function earlierRecord(
  earlier: readonly FileRecord[],
  file: string,
  oneFileOnEachSide: boolean,
): FileRecord | undefined {
  const alone = oneFileOnEachSide ? earlier[0] : undefined;
  return earlier.find((f) => f.file === file) ?? alone;
}
