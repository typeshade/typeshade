import { sizeOf } from '../../core/explain/operations.js';
import type { LoopRow } from './report.js';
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

const formOf = (l: LoopRow): string =>
  l.form === 'loop' ? plural(l.copies, 'loop') : l.form.replaceAll('-', ' ');

function whyOf(rows: readonly (readonly [title: string, row: LoopRow])[]): string {
  const given = rows.filter(([, r]) => r.why !== null);
  const reasons = new Set(given.map(([, r]) => r.why));
  if (reasons.size <= 1) return given[0]?.[1].why ?? '';
  return given.map(([title, r]) => `${title}: ${r.why!}`).join('; ');
}

const turnSize = ({ operationsInOneTurn: turn }: LoopRow): number =>
  turn === null ? -1 : sizeOf(turn);

export function loopLines(tables: readonly NamedTable[], home: string): readonly string[] {
  const [, first] = tables[0]!;
  if (first.loops.length === 0) return ['  no loops'];
  const inOrder = largestFirst(
    first.loops.map((loop, i) => ({ loop, i })),
    ({ loop }) => turnSize(loop),
  );
  const rows = inOrder.map(({ loop, i }) => {
    const each = tables.map(([title, t]) => [title, t.loops[i]!] as const);
    const mark = loop.byCompiler ? ' *' : '';
    return [
      `line ${linesOf([loop, ...loop.alsoAt], home)}${mark}`,
      shownCount(loop.turns),
      shownCount(loop.atMostInOneRun),
      ...operationCells(loop.operationsInOneTurn),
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
        right('math calls in one turn'),
        right('arithmetic in one turn'),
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
