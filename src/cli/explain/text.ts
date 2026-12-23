import type { Place } from '../../core/explain/count.js';
import type {
  EntryRecord,
  FileRecord,
  FunctionRow,
  LoopRow,
  TargetRecord,
  TargetTable,
} from './report.js';
import { table, type Column } from './table.js';

export const FUNCTIONS_SHOWN = 12;
const LINES_SHOWN = 8;

const TARGETS = [
  ['WGSL', 'wgsl'],
  ['GLSL', 'glsl'],
] as const;

type NamedTable = readonly [title: string, table: TargetTable];

const left = (title: string): Column => ({ title, align: 'left' });
const right = (title: string): Column => ({ title, align: 'right' });
const shownCount = (n: number | null): string => (n === null ? 'unknown' : String(n));
const plural = (n: number, word: string): string => `${String(n)} ${word}${n === 1 ? '' : 's'}`;

function linesOf(places: readonly Place[], home: string): string {
  const times = new Map<string, number>();
  for (const p of places) {
    const line = p.file === home ? String(p.line) : `${String(p.line)} of ${p.file}`;
    times.set(line, (times.get(line) ?? 0) + 1);
  }
  const all = [...times].map(([line, n]) => (n === 1 ? line : `${line} (${String(n)} times)`));
  const more = all.length - LINES_SHOWN;
  return more <= 0
    ? all.join(', ')
    : `${all.slice(0, LINES_SHOWN).join(', ')} and ${plural(more, 'more line')}`;
}

const formOf = (l: LoopRow): string =>
  l.form === 'loop' ? plural(l.copies, 'loop') : l.form.replaceAll('-', ' ');

function whyOf(rows: readonly (readonly [title: string, row: LoopRow])[]): string {
  const given = rows.filter(([, r]) => r.why !== null);
  const reasons = new Set(given.map(([, r]) => r.why));
  if (reasons.size <= 1) return given[0]?.[1].why ?? '';
  return given.map(([title, r]) => `${title}: ${r.why!}`).join('; ');
}

function loopLines(tables: readonly NamedTable[], home: string): readonly string[] {
  const [, first] = tables[0]!;
  if (first.loops.length === 0) return ['  no loops'];
  const rows = first.loops.map((loop, i) => {
    const each = tables.map(([title, t]) => [title, t.loops[i]!] as const);
    const mark = loop.byCompiler ? ' *' : '';
    return [
      `line ${linesOf([loop, ...loop.alsoAt], home)}${mark}`,
      shownCount(loop.turns),
      shownCount(loop.atMostInOneRun),
      ...each.map(([, r]) => formOf(r)),
      whyOf(each),
    ];
  });
  return [
    ...table(
      [
        left('loops'),
        right('turns'),
        right('at most in one run'),
        ...tables.map(([title]) => right(title)),
        left('why it stays a loop'),
      ],
      rows,
    ),
    ...(first.loops.some((l) => l.byCompiler)
      ? ['  * the compiler wrote this loop for the code at that line, such as an array method']
      : []),
  ];
}

function functionLines(entry: EntryRecord, all: readonly FunctionRow[], home: string) {
  const isEntry = (f: FunctionRow): boolean => f.name === entry.name && f.line === entry.line;
  const first = all.slice(0, FUNCTIONS_SHOWN);
  const shown = first.some(isEntry)
    ? first
    : [...first.slice(0, FUNCTIONS_SHOWN - 1), ...all.filter(isEntry)];
  const rows = shown.map((f) => [
    f.name,
    f.file === home ? String(f.line) : `${String(f.line)} of ${f.file}`,
    shownCount(f.atMostInOneRun),
    isEntry(f) ? 'the entry' : linesOf(f.calledAt, home),
  ]);
  const more = all.length - shown.length;
  return [
    ...table(
      [left('functions'), right('line'), right('at most in one run'), left('called at line')],
      rows,
    ),
    ...(more > 0 ? [`  and ${plural(more, 'more function')}; --format json gives all`] : []),
  ];
}

function unknownLines(t: TargetTable, home: string): readonly string[] {
  const reasons = [...t.loops, ...t.functions].flatMap((r) => r.unknown);
  const lines = reasons.map((u) => `  unknown, line ${linesOf([u], home)}: ${u.reason}`);
  return [...new Set(lines)];
}

const oneLine = (reason: string): string => reason.replace(/\s*\n\s*/g, ' ');

function targetLine(title: string, t: TargetRecord): readonly string[] {
  if ('refused' in t) return [`  ${title} cannot hold this entry: ${oneLine(t.refused)}`];
  if ('notReported' in t) return [`  ${title}, not reported yet: ${t.notReported}`];
  return [];
}

function entryLines(entry: EntryRecord, home: string): readonly string[] {
  const where = entry.file === home ? '' : ` of ${entry.file}`;
  const head = `${entry.name}, @${entry.stage}, line ${String(entry.line)}${where}`;
  const notes = TARGETS.flatMap(([title, key]) => targetLine(title, entry[key]));
  const tables = TARGETS.flatMap(([title, key]): NamedTable[] => {
    const t = entry[key];
    return 'loops' in t ? [[title, t]] : [];
  });
  const lines = [head, '', ...(notes.length === 0 ? [] : [...notes, ''])];
  if (tables.length === 0) return lines;
  const [, first] = tables[0]!;
  const unknown = unknownLines(first, home);
  return [
    ...lines,
    ...loopLines(tables, home),
    '',
    ...functionLines(entry, first.functions, home),
    '',
    ...(unknown.length === 0 ? [] : [...unknown, '']),
  ];
}

function unreachedLine({ file, reachedByNoEntry: all }: FileRecord): readonly string[] {
  if (all.length === 0) return [];
  const shown = all.slice(0, FUNCTIONS_SHOWN).map((f) => `${f.name}, line ${linesOf([f], file)}`);
  const more = all.length - shown.length;
  const rest = more > 0 ? ` and ${plural(more, 'more function')}; --format json gives all` : '';
  return [`no entry reaches these functions: ${shown.join('; ')}${rest}`];
}

export function explainText(file: FileRecord): string {
  const kernels = file.notReported.filter(
    (n) => !file.entries.some((e) => e.name === n.name && e.line === n.line),
  );
  const lines = [
    file.file,
    '',
    ...(file.entries.length === 0
      ? ['no entry: nothing in this file runs without a call from another file or a host', '']
      : []),
    ...file.entries.flatMap((e) => entryLines(e, file.file)),
    ...kernels.map((n) => `not reported yet: ${n.name}, line ${String(n.line)}, ${n.what}`),
    ...unreachedLine(file),
    ...(kernels.length + file.reachedByNoEntry.length === 0 ? [] : ['']),
  ];
  return `${lines.join('\n')}\n`;
}
