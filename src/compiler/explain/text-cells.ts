import type { Place } from '../../core/explain/count.js';
import type { OperationCount, Operations } from '../../core/explain/operations.js';
import type { Column } from './table.js';
import type { LoopRow, TargetTable } from './report.js';

const LINES_SHOWN = 8;

export type NamedTable = readonly [title: string, table: TargetTable];

export const left = (title: string): Column => ({ title, align: 'left' });
export const right = (title: string): Column => ({ title, align: 'right' });
export const shownCount = (n: number | null): string => (n === null ? 'unknown' : String(n));
export const plural = (n: number, word: string): string =>
  `${String(n)} ${word}${n === 1 ? '' : word.endsWith('ch') ? 'es' : 's'}`;

export const formOf = (l: LoopRow): string =>
  l.form === 'loop' ? plural(l.copies, 'loop') : l.form.replaceAll('-', ' ');

export const signed = ({ value, countedOnce }: OperationCount): string =>
  `${shownCount(value)}${value !== null && countedOnce.length > 0 ? '+' : ''}`;

export const operationCells = (o: Operations | null): readonly string[] =>
  o === null ? ['-', '-'] : [signed(o.mathCalls), signed(o.arithmetic)];

export function linesOf(places: readonly Place[], home: string): string {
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

export const largestFirst = <T>(rows: readonly T[], size: (row: T) => number): readonly T[] =>
  [...rows].sort((a, b) => (size(a) === size(b) ? 0 : size(b) > size(a) ? 1 : -1));

export const oneLine = (reason: string): string => reason.replace(/\s*\n\s*/g, ' ');
