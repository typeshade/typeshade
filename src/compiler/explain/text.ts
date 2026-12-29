import type { Place } from '../../core/explain/count.js';
import {
  CALLED_BY_A_HOST,
  DRIVER_NOT_YET,
  DRIVER_SEVERAL_VERTICES,
  GLSL_REFUSED,
  type DriverRecord,
  type EntryRecord,
  type FileRecord,
  type FunctionRow,
  type LoopRow,
  type NotReported,
  type TargetRecord,
  type TargetTable,
} from './report.js';
import { deviceOf } from './device.js';
import { table, type Column } from './table.js';

const LINES_SHOWN = 8;
const NO_SOURCE_LINE = 'no source line known';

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

function shareOf(characters: number, all: number): string {
  const percent = all === 0 ? 0 : Math.round((100 * characters) / all);
  return `${String(characters)} ${String(percent).padStart(3)}%`;
}

function formsOf(f: FunctionRow): string {
  const functions = plural(f.emittedFunctions, 'function');
  const forms = [
    ...(f.emittedFunctions > 0 ? [functions] : []),
    ...(f.inRecursion ? ['in the loop of its recursion'] : []),
    ...(f.callSitesInlined > 0 ? [`${plural(f.callSitesInlined, 'call site')} inlined`] : []),
  ];
  return forms.length === 0 ? functions : forms.join(', ');
}

function inTheText(rows: readonly (readonly [title: string, row: FunctionRow])[]): string {
  const forms = new Set(rows.map(([, f]) => formsOf(f)));
  if (forms.size === 1) return [...forms][0]!;
  return rows.map(([title, f]) => `${title}: ${formsOf(f)}`).join('; ');
}

function functionLines(
  entry: EntryRecord,
  tables: readonly NamedTable[],
  home: string,
  limit: number,
) {
  const all = tables[0]![1].functions;
  const isEntry = (f: FunctionRow): boolean => f.id === entry.id;
  const first = all.slice(0, limit);
  const shown = first.some(isEntry)
    ? first
    : [...first.slice(0, limit - 1), ...all.filter(isEntry)];
  const rows = shown.map((f) => {
    const each = tables.map(
      ([title, t]) => [title, t.functions.find((g) => g.id === f.id)!, t] as const,
    );
    return [
      f.name,
      f.file === home ? String(f.line) : `${String(f.line)} of ${f.file}`,
      shownCount(f.atMostInOneRun),
      ...each.map(([, g, t]) => shareOf(g.characters, t.characters)),
      isEntry(f) ? 'the entry' : linesOf(f.calledAt, home),
      inTheText(each.map(([title, g]) => [title, g])),
    ];
  });
  const noLine = tables.map(([, t]) => shareOf(t.noSourceLine, t.characters));
  const more = all.length - shown.length;
  return [
    ...table(
      [
        left('functions'),
        right('line'),
        right('at most in one run'),
        ...tables.map(([title]) => right(title)),
        left('called at line'),
        left('in the text'),
      ],
      [...rows, [NO_SOURCE_LINE, '', '', ...noLine, '', '']],
    ),
    ...(more > 0 ? [`  and ${plural(more, 'more function')}; --format json gives all`] : []),
  ];
}

function entryNumberLines(tables: readonly NamedTable[]): readonly string[] {
  const row = (title: string, number: (t: TargetTable) => number | null): readonly string[] => [
    title,
    ...tables.map(([, t]) => shownCount(number(t))),
  ];
  const what = new Set(tables.flatMap(([, t]) => t.textureReads.includes));
  const includes = [...what].map((reads) => {
    const titles = tables.filter(([, t]) => t.textureReads.includes.includes(reads));
    return `  the texture reads of ${titles.map(([title]) => title).join(' and ')} include ${reads}`;
  });
  return [
    ...table(
      [left(''), ...tables.map(([title]) => right(title))],
      [
        row('characters in the functions it reaches', (t) => t.characters),
        row('texture reads in one run, at least', (t) => t.textureReads.atLeast),
        row('texture reads in one run, at most', (t) => t.textureReads.atMost),
      ],
    ),
    ...includes,
  ];
}

function unknownLines(tables: readonly NamedTable[], home: string): readonly string[] {
  const [, first] = tables[0]!;
  const reads = tables.map(([, t]) => t.textureReads);
  const reasons = [...first.loops, ...first.functions, ...reads].flatMap((r) => r.unknown);
  const lines = reasons.map((u) => `  unknown, line ${linesOf([u], home)}: ${u.reason}`);
  return [...new Set(lines)];
}

const oneLine = (reason: string): string => reason.replace(/\s*\n\s*/g, ' ');

function targetLine(title: string, t: TargetRecord): readonly string[] {
  if ('refused' in t) return [`  ${title} cannot hold this entry: ${oneLine(t.refused)}`];
  if ('notReported' in t) return [`  ${title}, not reported yet: ${t.notReported}`];
  return [];
}

const DRIVER_LABEL = 31;

function driverRecordLines(record: DriverRecord): readonly string[] {
  if (!('linkMilliseconds' in record)) {
    const why = record.notReported;
    const what = why === DRIVER_SEVERAL_VERTICES ? 'not reported yet' : 'no number';
    const said = why.startsWith(GLSL_REFUSED) ? GLSL_REFUSED : oneLine(why);
    return [`  driver compiler: FXC, ${what}: ${said}`];
  }
  const number = (label: string, value: string, by: string) =>
    `    ${label.padEnd(DRIVER_LABEL)}${value}   (${by})`;
  const seconds = `${(record.linkMilliseconds / 1000).toFixed(1)} s`;
  const where = `${record.browser ?? 'Edge'}, ${deviceOf(record.renderer)}, Direct3D 11`;
  return [
    `  driver compiler: FXC, linked with ${record.linkedWith}`,
    number('link time on this machine', seconds, where),
    record.instructionSlots === null
      ? `    ${'instruction slots'.padEnd(DRIVER_LABEL)}not read: ${record.notReported!}`
      : number('instruction slots', String(record.instructionSlots), record.compiler!),
  ];
}

function driverLines(entry: EntryRecord, notReported: readonly NotReported[]): readonly string[] {
  if (entry.driver !== undefined) return driverRecordLines(entry.driver);
  return notReported
    .filter((n) => n.what.startsWith(DRIVER_NOT_YET))
    .filter((n) => n.name === entry.name && n.line === entry.line)
    .map((n) => `  driver compiler: FXC, not reported yet: ${n.what.slice(DRIVER_NOT_YET.length)}`);
}

function entryLines(
  entry: EntryRecord,
  home: string,
  notReported: readonly NotReported[],
  limit: number,
): readonly string[] {
  const where = entry.file === home ? '' : ` of ${entry.file}`;
  const head = `${entry.name}, @${entry.stage}, line ${String(entry.line)}${where}`;
  const notes = TARGETS.flatMap(([title, key]) => targetLine(title, entry[key]));
  const tables = TARGETS.flatMap(([title, key]): NamedTable[] => {
    const t = entry[key];
    return 'loops' in t ? [[title, t]] : [];
  });
  const driver = driverLines(entry, notReported);
  const lines = [
    head,
    '',
    ...(driver.length === 0 ? [] : [...driver, '']),
    ...(notes.length === 0 ? [] : [...notes, '']),
  ];
  if (tables.length === 0) return lines;
  const unknown = unknownLines(tables, home);
  return [
    ...lines,
    ...entryNumberLines(tables),
    '',
    ...loopLines(tables, home),
    '',
    ...functionLines(entry, tables, home, limit),
    '',
    ...(unknown.length === 0 ? [] : [...unknown, '']),
  ];
}

function unreachedLine(
  { file, reachedByNoEntry: all }: FileRecord,
  limit: number,
): readonly string[] {
  if (all.length === 0) return [];
  const shown = all.slice(0, limit).map((f) => `${f.name}, line ${linesOf([f], file)}`);
  const more = all.length - shown.length;
  const rest = more > 0 ? ` and ${plural(more, 'more function')}; --format json gives all` : '';
  return [`no entry reaches these functions: ${shown.join('; ')}${rest}`];
}

export function explainText(file: FileRecord, functionsShown: number): string {
  const kernels = file.notReported.filter((n) => n.what === CALLED_BY_A_HOST);
  const lines = [
    file.file,
    '',
    ...(file.entries.length === 0
      ? ['no entry: nothing in this file runs without a call from another file or a host', '']
      : []),
    ...file.entries.flatMap((e) => entryLines(e, file.file, file.notReported, functionsShown)),
    ...kernels.map((n) => `not reported yet: ${n.name}, line ${String(n.line)}, ${n.what}`),
    ...unreachedLine(file, functionsShown),
    ...(kernels.length + file.reachedByNoEntry.length === 0 ? [] : ['']),
  ];
  return `${lines.join('\n')}\n`;
}
