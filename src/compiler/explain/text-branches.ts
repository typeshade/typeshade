import type { ArmRow, BranchRow } from './branch-rows.js';
import type { EntryRecord } from './report.js';
import { table } from './table.js';
import { left, linesOf, operationCells, plural, right } from './text-cells.js';

const BRANCHES_SHOWN = 8;
const TITLE = 'one run, by branch';

const TARGETS = [
  ['WGSL', 'wgsl'],
  ['GLSL', 'glsl'],
] as const;

export function bothArmsLines({ forText }: EntryRecord, home: string): readonly string[] {
  const titles = new Map<string, string[]>();
  for (const [title, key] of TARGETS) {
    const places = forText.bothArms[key];
    if (places.length === 0) continue;
    const lines = `${places.length === 1 ? 'line' : 'lines'} ${linesOf(places, home)}`;
    titles.set(lines, [...(titles.get(lines) ?? []), title]);
  }
  return [...titles].map(
    ([lines, by]) =>
      `  ${by.join(' and ')} ${by.length === 1 ? 'computes' : 'compute'} both arms: ${lines}`,
  );
}

interface ShownArm {
  readonly file: string;
  readonly arm: ArmRow;
  readonly name: string;
  readonly sharesItsLine: boolean;
}

function armsOf(
  branch: BranchRow,
  all: readonly BranchRow[],
  names: ReadonlyMap<number, string>,
): readonly ShownArm[] {
  const { file, line } = branch;
  const onItsLine = all.filter(
    (b) => b.line === line && b.file === file && b.function === branch.function,
  );
  const name = branch.function === null ? '' : names.get(branch.function)!;
  return branch.arms.map((arm) => ({ file, arm, name, sharesItsLine: onItsLine.length > 1 }));
}

const withNoColumn = ({ file, arm, name }: ShownArm): string =>
  [file, arm.line, arm.kind, name].join('\n');

function rowsOf(shown: readonly ShownArm[], home: string): readonly (readonly string[])[] {
  const alike = new Map<string, number>();
  for (const row of shown.map(withNoColumn)) alike.set(row, (alike.get(row) ?? 0) + 1);
  return shown.map((row) => {
    const { file, arm, name, sharesItsLine } = row;
    const column = sharesItsLine || alike.get(withNoColumn(row))! > 1;
    const place = `line ${String(arm.line)}${column ? `:${String(arm.column)}` : ''}`;
    const where = file === home ? '' : ` of ${file}`;
    return [place + where, arm.kind, name, ...operationCells(arm.operations)];
  });
}

export function branchLines(
  { writtenBranches, writtenOperations, forText }: EntryRecord,
  home: string,
  allAreIn: string,
): readonly string[] {
  if (writtenBranches === null) {
    const { unknown } = writtenOperations.mathCalls;
    const why = unknown.map((u) => `line ${linesOf([u], home)}: ${u.reason}`).join('; ');
    return ['', `  ${TITLE}: not counted, ${why}`];
  }
  const counted = forText.branchesWithOperations;
  const shown = writtenBranches.slice(0, Math.min(counted, BRANCHES_SHOWN));
  const more = counted - shown.length;
  const empty = writtenBranches.length - counted;
  const rest = [
    ...(more === 0 ? [] : [plural(more, 'more branch')]),
    ...(empty === 0 ? [] : [`${plural(empty, 'branch')} with no operation`]),
  ];
  if (shown.length === 0) return empty === 0 ? [] : ['', `  ${TITLE}: ${rest.join()}; ${allAreIn}`];
  const cells = rowsOf(
    shown.flatMap((b) => armsOf(b, writtenBranches, forText.functionNames)),
    home,
  );
  const width = Math.max(...cells.map(([place]) => place!.length));
  return [
    '',
    ...table(
      [left(TITLE), left('in'), right('math calls'), right('arithmetic')],
      cells.map(([place, kind, ...others]) => [`${place!.padEnd(width)}  ${kind!}`, ...others]),
    ),
    ...(rest.length === 0 ? [] : [`  ${rest.map((r) => `and ${r}`).join(', ')}; ${allAreIn}`]),
  ];
}
