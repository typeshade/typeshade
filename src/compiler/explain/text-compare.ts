import { sizeOf, type OperationKind } from '../../core/explain/operations.js';
import { NO_SOURCE_LINE } from './text-functions.js';
import { compareTables, entryPairs, isTable, type Change, type TableChange } from './compare.js';
import type { EntryRecord, FileRecord, FunctionRow, LoopRow, TargetTable } from './report.js';
import { SIGN_MEANS } from './text.js';
import { table } from './table.js';
import {
  formOf,
  largestFirst,
  left,
  linesOf,
  operationCells,
  right,
  shownCount,
  signed,
} from './text-cells.js';

export const NOT_THE_TIME =
  'A smaller number is not a shorter time on a GPU: measure both versions there. The compiler can ' +
  'share or merge code, so the numbers of a function can move with no edit to it.';

const TARGETS = [
  ['WGSL', 'wgsl'],
  ['GLSL', 'glsl'],
] as const;

const NONE = 'none';

interface Homes {
  readonly before: string;
  readonly after: string;
}

interface Cell {
  readonly text: string;
  readonly exact: number | null;
}

interface Row {
  readonly title: string;
  readonly of: (t: TargetTable) => Cell;
}

const plain = (n: number | null): Cell => ({ text: shownCount(n), exact: n });

const countedOnce = (tables: Tables, kind: OperationKind): boolean =>
  tables.some(([, { before, after }]) =>
    [before, after].some((t) => t.operations[kind].countedOnce.length > 0),
  );

const operationRow = (tables: Tables, kind: OperationKind, name: string): Row => ({
  title: countedOnce(tables, kind) ? `${name}, unknown loops once` : `${name} in one run, at most`,
  of: ({ operations }) => ({
    text: signed(operations[kind]),
    exact: operations[kind].countedOnce.length > 0 ? null : operations[kind].value,
  }),
});

const entryRows = (tables: Tables): readonly Row[] => [
  operationRow(tables, 'mathCalls', 'math calls'),
  operationRow(tables, 'arithmetic', 'arithmetic'),
  { title: 'characters in the functions it reaches', of: (t) => plain(t.characters) },
  { title: 'texture reads in one run, at least', of: (t) => plain(t.textureReads.atLeast) },
  { title: 'texture reads in one run, at most', of: (t) => plain(t.textureReads.atMost) },
];

const isPartial = ({ text }: Cell): boolean => text.endsWith('+');

function changeOf(before: Cell, after: Cell): string {
  if (isPartial(before) !== isPartial(after)) return 'not comparable';
  const [b, a] = [before.exact, after.exact];
  if (b === null || a === null || b === 0 || b === a) return '';
  const p = (100 * (a - b)) / b;
  const sign = p < 0 ? '-' : '+';
  const size = Math.abs(p);
  if (size < 0.05) return `${sign}<0.1%`;
  if (p < 0 && a > 0 && size >= 99.5) return '-99.9%';
  return `${sign}${size < 10 ? size.toFixed(1) : String(Math.round(size))}%`;
}

const moved = (before: string | undefined, after: string | undefined): string =>
  before === after ? (before ?? '') : `${before ?? NONE} -> ${after ?? NONE}`;

type Tables = readonly (readonly [title: string, change: TableChange])[];

function entryNumbers(tables: Tables): readonly string[] {
  const rows = entryRows(tables).flatMap(({ title, of }) => {
    const cells = tables.map(([, { before, after }]) => [of(before), of(after)] as const);
    if (cells.every(([b, a]) => b.text === a.text)) return [];
    return [[title, ...cells.flatMap(([b, a]) => [b.text, a.text, changeOf(b, a)])]];
  });
  if (rows.length === 0) return [];
  return [
    ...table(
      [
        left(''),
        ...tables.flatMap(([title]) => [right(`${title} before`), right('after'), right('change')]),
      ],
      rows,
    ),
    '',
  ];
}

const functionCells = (f: FunctionRow | undefined): readonly (string | undefined)[] =>
  f === undefined
    ? [undefined, undefined, undefined, undefined]
    : [shownCount(f.atMostInOneRun), ...operationCells(f.operations), String(f.characters)];

const loopCells = (l: LoopRow | undefined): readonly (string | undefined)[] =>
  l === undefined
    ? [undefined, undefined, undefined, undefined, undefined]
    : [
        shownCount(l.turns),
        shownCount(l.atMostInOneRun),
        ...operationCells(l.operationsInOneTurn),
        formOf(l),
      ];

function changedCells<T>(
  { before, after }: Change<T>,
  cells: (row: T | undefined) => readonly (string | undefined)[],
): readonly string[] | undefined {
  const [b, a] = [cells(before), cells(after)];
  if (b.every((cell, i) => cell === a[i])) return undefined;
  return a.map((cell, i) => moved(b[i], cell));
}

const operationsMoved = ({ before, after }: Change<FunctionRow>): number =>
  Math.abs(
    (after === undefined ? 0 : sizeOf(after.operations)) -
      (before === undefined ? 0 : sizeOf(before.operations)),
  );

type Rows = readonly (readonly string[])[];

function functionRows({ before, after, functions }: TableChange, home: string): Rows {
  const rows = largestFirst(functions, operationsMoved).flatMap((pair) => {
    const cells = changedCells(pair, functionCells);
    const { name } = (pair.after ?? pair.before)!;
    return cells === undefined
      ? []
      : [[name, pair.after === undefined ? '' : linesOf([pair.after], home), ...cells]];
  });
  const noLine = changedCells({ before, after }, (t) => [
    '-',
    ...operationCells(t!.noSourceLineOperations),
    String(t!.noSourceLine),
  ]);
  return noLine === undefined ? rows : [...rows, [NO_SOURCE_LINE, '', ...noLine]];
}

const functionTable = (title: string, rows: Rows): readonly string[] =>
  rows.length === 0
    ? []
    : [
        ...table(
          [
            left(`functions, ${title}`),
            right('line'),
            right('at most in one run'),
            right('math calls'),
            right('arithmetic'),
            right('characters'),
          ],
          rows,
        ),
        '',
      ];

function loopRows({ loops }: TableChange, home: string): Rows {
  return loops.flatMap(({ owner, before, after }) => {
    const cells = changedCells({ before, after }, loopCells);
    if (cells === undefined) return [];
    if (before !== undefined && after !== undefined)
      return [[linesOf([after], home), owner, ...cells]];
    const only = (after ?? before)!;
    const side = after === undefined ? 'before' : 'after';
    return [[`${linesOf([only], home)}, ${side}`, owner, ...loopCells(only).map((c) => c!)]];
  });
}

const loopTable = (title: string, rows: Rows): readonly string[] =>
  rows.length === 0
    ? []
    : [
        ...table(
          [
            left(`loops, ${title}, line`),
            left('in'),
            right('turns'),
            right('at most in one run'),
            right('math calls in one turn'),
            right('arithmetic in one turn'),
            right('in the text'),
          ],
          rows,
        ),
        '',
      ];

function rowTables(tables: Tables, home: string): readonly string[] {
  const sides = tables.map(([title, change]) => ({
    title,
    loops: loopRows(change, home),
    functions: functionRows(change, home),
  }));
  const hasRows = (s: (typeof sides)[number]): boolean => s.loops.length + s.functions.length > 0;
  const shown = sides.find(hasRows);
  if (shown === undefined) return [];
  const other = sides.find((s) => s !== shown);
  const withoutText = (s: typeof shown): string =>
    JSON.stringify([s.loops, s.functions.map((row) => row.slice(0, -1))]);
  const changedToo = other !== undefined && hasRows(other);
  const note = changedToo
    ? `changed in another way in ${other.title}: --format json gives both`
    : `did not change in ${other?.title ?? ''}`;
  const differs = other !== undefined && withoutText(shown) !== withoutText(other);
  return [
    ...loopTable(shown.title, shown.loops),
    ...functionTable(shown.title, shown.functions),
    ...(differs ? [`  the loops and the functions ${note}`, ''] : []),
  ];
}

function targetNote(title: string, before: EntryRecord, after: EntryRecord, key: 'wgsl' | 'glsl') {
  const said = (e: EntryRecord): string => {
    const t = e[key];
    if (isTable(t)) return 'a program';
    return 'refused' in t ? `refused (${t.refused.replace(/\s*\n\s*/g, ' ')})` : 'not reported yet';
  };
  const [b, a] = [said(before), said(after)];
  return isTable(before[key]) && isTable(after[key]) ? [] : [{ title, before: b, after: a }];
}

function entryChange(before: EntryRecord, after: EntryRecord, homes: Homes): readonly string[] {
  const home = homes.after;
  const tables: Tables = TARGETS.flatMap(([title, key]) => {
    const [b, a] = [before[key], after[key]];
    return isTable(b) && isTable(a) ? [[title, compareTables(b, a, homes)] as const] : [];
  });
  const notes = TARGETS.flatMap(([title, key]) => targetNote(title, before, after, key));
  const numbers = [...entryNumbers(tables), ...rowTables(tables, home)];
  const turned = notes.filter((n) => n.before !== n.after);
  if (numbers.length + turned.length === 0) return [];
  return [
    `${after.name}, @${after.stage}, line ${linesOf([after], home)}`,
    '',
    ...notes.map((n) =>
      n.before === n.after
        ? `  ${n.title}, before and after: ${n.after}`
        : `  ${n.title}, before: ${n.before}; after: ${n.after}`,
    ),
    ...(notes.length === 0 ? [] : ['']),
    ...numbers,
  ];
}

const notCompared = (before: EntryRecord, after: EntryRecord): string => {
  const titles = TARGETS.filter(([, key]) => !isTable(before[key]) || !isTable(after[key]));
  return titles.length === 0
    ? ''
    : ` (${titles.map(([title]) => title).join(' and ')} not compared)`;
};

export function compareText(before: FileRecord, after: FileRecord, against: string): string {
  const homes = { before: before.file, after: after.file };
  const source = before.file === after.file ? '' : `${before.file} in `;
  const lines: string[] = [`${after.file}, against ${source}${against}`, ''];
  const same: string[] = [];
  const ofOneSide: string[] = [];
  for (const { before: b, after: a } of entryPairs(before, after)) {
    if (b === undefined) ofOneSide.push(`new entry: ${a!.name}, @${a!.stage}`);
    else if (a === undefined) ofOneSide.push(`entry that is gone: ${b.name}, @${b.stage}`);
    else {
      const change = entryChange(b, a, homes);
      if (change.length === 0) same.push(`${a.name}${notCompared(b, a)}`);
      lines.push(...change);
    }
  }
  lines.push(...ofOneSide);
  if (same.length > 0) lines.push(`no number of WGSL or GLSL changed: ${same.join(', ')}`);
  if (after.entries.length + before.entries.length === 0) lines.push('no entry in either report');
  const text = lines.join('\n').trimEnd();
  return `${text}\n\n${/\d\+/.test(text) ? `${SIGN_MEANS}\n\n` : ''}`;
}
