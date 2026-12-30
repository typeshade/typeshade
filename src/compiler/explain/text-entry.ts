import { byPlace, type Place } from '../../core/explain/count.js';
import type { OperationKind, Operations } from '../../core/explain/operations.js';
import type { EntryRecord, TargetTable } from './report.js';
import { table } from './table.js';
import { bothArmsLines } from './text-branches.js';
import { left, linesOf, right, shownCount, signed, type NamedTable } from './text-cells.js';

type Side = readonly [title: string, operations: Operations];

const AS_WRITTEN = 'as written';

const KINDS: readonly (readonly [OperationKind, string])[] = [
  ['mathCalls', 'math calls'],
  ['arithmetic', 'arithmetic'],
];

const sidesOf = (entry: EntryRecord, tables: readonly NamedTable[]): readonly Side[] => [
  [AS_WRITTEN, entry.writtenOperations],
  ...tables.map(([title, t]): Side => [title, t.operations]),
];

function onceOnOneSide(sides: readonly Side[], home: string): readonly string[] {
  const known = sides.filter(([, o]) => KINDS.every(([k]) => o[k].value !== null));
  const places = new Map<string, { place: Place; titles: Set<string> }>();
  for (const [title, o] of known)
    for (const [kind] of KINDS)
      for (const place of o[kind].countedOnce) {
        const key = `${place.file}:${String(place.line)}`;
        const at = places.get(key) ?? { place, titles: new Set<string>() };
        at.titles.add(title);
        places.set(key, at);
      }
  return [...places.values()]
    .filter(({ titles }) => titles.size < known.length)
    .sort((a, b) => byPlace(a.place, b.place))
    .map(({ place, titles }) => {
      const sidesNamed = [...titles].map((t) => (t === AS_WRITTEN ? t : `in ${t}`)).join(' and ');
      return `  the loop of line ${linesOf([place], home)} counts as one turn ${sidesNamed} only`;
    });
}

export function entryNumberLines(
  entry: EntryRecord,
  tables: readonly NamedTable[],
  home: string,
): readonly string[] {
  const sides = sidesOf(entry, tables);
  const operationRows = KINDS.map(([kind, name]) => {
    const once = sides.some(([, o]) => o[kind].countedOnce.length > 0);
    return [
      once ? `${name}, unknown loops once` : `${name} in one run, at most`,
      ...sides.map(([, o]) => signed(o[kind])),
    ];
  });
  const row = (title: string, number: (t: TargetTable) => number | null): readonly string[] => [
    title,
    '',
    ...tables.map(([, t]) => shownCount(number(t))),
  ];
  const what = new Set(tables.flatMap(([, t]) => t.textureReads.includes));
  const includes = [...what].map((reads) => {
    const titles = tables.filter(([, t]) => t.textureReads.includes.includes(reads));
    return `  the texture reads of ${titles.map(([title]) => title).join(' and ')} include ${reads}`;
  });
  return [
    ...table(
      [left(''), ...sides.map(([title]) => right(title))],
      [
        ...operationRows,
        row('characters in the functions it reaches', (t) => t.characters),
        row('texture reads in one run, at least', (t) => t.textureReads.atLeast),
        row('texture reads in one run, at most', (t) => t.textureReads.atMost),
      ],
    ),
    ...bothArmsLines(entry, home),
    ...onceOnOneSide(sides, home),
    ...includes,
  ];
}
