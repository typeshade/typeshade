import { sizeOf } from '../../core/explain/operations.js';
import type { EntryRecord, FunctionRow } from './report.js';
import { table } from './table.js';
import {
  largestFirst,
  left,
  linesOf,
  operationCells,
  plural,
  right,
  shownCount,
  type NamedTable,
} from './text-cells.js';

export const NO_SOURCE_LINE = 'no source line known';
const MOST_SHOWN = 8;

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

function shownOf(
  rows: readonly FunctionRow[],
  isEntry: (f: FunctionRow) => boolean,
  atLeast: number,
): readonly FunctionRow[] {
  const byOperations = largestFirst(rows, (f) => sizeOf(f.operations));
  if (rows.length <= atLeast) return byOperations;
  const byCharacters = largestFirst(rows, (f) => f.characters);
  const chosen = new Set([
    ...byOperations.slice(0, MOST_SHOWN),
    ...byCharacters.slice(0, MOST_SHOWN),
    ...rows.filter(isEntry),
  ]);
  for (const f of byOperations) if (chosen.size < atLeast) chosen.add(f);
  return byOperations.filter((f) => chosen.has(f));
}

export function functionLines(
  entry: EntryRecord,
  tables: readonly NamedTable[],
  home: string,
  atLeast: number,
): readonly string[] {
  const [, first] = tables[0]!;
  const all = first.functions;
  const isEntry = (f: FunctionRow): boolean => f.id === entry.id;
  const shown = shownOf(all, isEntry, atLeast);
  const rows = shown.map((f) => {
    const each = tables.map(
      ([title, t]) => [title, t.functions.find((g) => g.id === f.id)!, t] as const,
    );
    return [
      f.name,
      f.file === home ? String(f.line) : `${String(f.line)} of ${f.file}`,
      shownCount(f.atMostInOneRun),
      ...operationCells(f.operations),
      ...each.map(([, g, t]) => shareOf(g.characters, t.characters)),
      isEntry(f) ? 'the entry' : linesOf(f.calledAt, home),
      inTheText(each.map(([title, g]) => [title, g])),
    ];
  });
  const noLine = [
    ...operationCells(first.noSourceLineOperations),
    ...tables.map(([, t]) => shareOf(t.noSourceLine, t.characters)),
  ];
  const unowned = sizeOf(first.noSourceLineOperations);
  const more = all.length - shown.length;
  return [
    ...(all.every((f) => sizeOf(f.operations) < unowned)
      ? [
          `  ${NO_SOURCE_LINE} has the most operations: the compiler wrote that code, or shared it with a function that this entry does not reach`,
        ]
      : []),
    ...table(
      [
        left('functions'),
        right('line'),
        right('at most in one run'),
        right('math calls'),
        right('arithmetic'),
        ...tables.map(([title]) => right(title)),
        left('called at line'),
        left('in the text'),
      ],
      [...rows, [NO_SOURCE_LINE, '', '', ...noLine, '', '']],
    ),
    ...(more > 0 ? [`  and ${plural(more, 'more function')}; --format json gives all`] : []),
  ];
}
