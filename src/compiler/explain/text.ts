import {
  CALLED_BY_A_HOST,
  type EntryRecord,
  type FileRecord,
  type TargetRecord,
} from './report.js';
import { linesOf, oneLine, plural, type NamedTable } from './text-cells.js';
import { driverLines } from './text-driver.js';
import { branchLines } from './text-branches.js';
import { entryNumberLines } from './text-entry.js';
import { functionLines } from './text-functions.js';
import { loopLines } from './text-loops.js';

const TARGETS = [
  ['WGSL', 'wgsl'],
  ['GLSL', 'glsl'],
] as const;

export const SIGN_MEANS =
  '+ after a number: a loop whose turns are unknown, or a recursion, counts as one turn, so the ' +
  'number is neither a maximum nor a minimum';

function unknownLines(
  entry: EntryRecord,
  tables: readonly NamedTable[],
  home: string,
): readonly string[] {
  const [, first] = tables[0]!;
  const reads = tables.map(([, t]) => t.textureReads);
  const counts = [entry.writtenOperations, ...tables.map(([, t]) => t.operations)].flatMap((o) => [
    o.mathCalls,
    o.arithmetic,
  ]);
  const reasons = [...first.loops, ...first.functions, ...reads, ...counts].flatMap(
    (r) => r.unknown,
  );
  const lines = reasons.map((u) => `  unknown, line ${linesOf([u], home)}: ${u.reason}`);
  return [...new Set(lines)];
}

const JSON_GIVES_ALL = '--format json gives all';

function targetLine(title: string, t: TargetRecord): readonly string[] {
  if ('refused' in t) return [`  ${title} cannot hold this entry: ${oneLine(t.refused)}`];
  if ('notReported' in t) return [`  ${title}, not reported yet: ${t.notReported}`];
  return [];
}

function entryLines(
  entry: EntryRecord,
  file: FileRecord,
  atLeastShown: number,
  allAreIn: string,
): readonly string[] {
  const home = file.file;
  const where = entry.file === home ? '' : ` of ${entry.file}`;
  const head = `${entry.name}, @${entry.stage}, line ${String(entry.line)}${where}`;
  const notes = TARGETS.flatMap(([title, key]) => targetLine(title, entry[key]));
  const tables = TARGETS.flatMap(([title, key]): NamedTable[] => {
    const t = entry[key];
    return 'loops' in t ? [[title, t]] : [];
  });
  const driver = driverLines(entry, file);
  const lines = [
    head,
    '',
    ...(driver.length === 0 ? [] : [...driver, '']),
    ...(notes.length === 0 ? [] : [...notes, '']),
  ];
  if (tables.length === 0) return lines;
  const unknown = unknownLines(entry, tables, home);
  return [
    ...lines,
    ...entryNumberLines(entry, tables, home),
    ...branchLines(entry, home, allAreIn),
    '',
    ...loopLines(tables, home),
    '',
    ...functionLines(entry, tables, home, atLeastShown),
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
  const rest = more > 0 ? ` and ${plural(more, 'more function')}; ${JSON_GIVES_ALL}` : '';
  return [`no entry reaches these functions: ${shown.join('; ')}${rest}`];
}

const hasSign = (file: FileRecord): boolean =>
  file.entries.some((e) =>
    [
      e.writtenOperations,
      ...TARGETS.flatMap(([, key]) => {
        const t = e[key];
        return 'loops' in t ? [t.operations] : [];
      }),
    ].some((o) => o.mathCalls.countedOnce.length + o.arithmetic.countedOnce.length > 0),
  );

export function explainText(
  file: FileRecord,
  functionsShown: number,
  allAreIn = JSON_GIVES_ALL,
): string {
  const kernels = file.notReported.filter((n) => n.what === CALLED_BY_A_HOST);
  const lines = [
    file.file,
    '',
    ...(file.entries.length === 0
      ? ['no entry: nothing in this file runs without a call from another file or a host', '']
      : []),
    ...file.entries.flatMap((e) => entryLines(e, file, functionsShown, allAreIn)),
    ...(hasSign(file) ? [SIGN_MEANS, ''] : []),
    ...kernels.map((n) => `not reported yet: ${n.name}, line ${String(n.line)}, ${n.what}`),
    ...unreachedLine(file, functionsShown),
    ...(kernels.length + file.reachedByNoEntry.length === 0 ? [] : ['']),
  ];
  return `${lines.join('\n')}\n`;
}
