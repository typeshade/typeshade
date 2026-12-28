import { appendFileSync, writeFileSync } from 'node:fs';
import { changed, type Row } from './compare.js';
import type { Args } from './args.js';
import type { Stats, Unmeasured } from './types.js';

export function table(head: readonly string[], rows: readonly (readonly string[])[]): string {
  return [head, head.map(() => '---'), ...rows]
    .map((cells) => `| ${cells.join(' | ')} |`)
    .join('\n');
}

export const cell = (text: string): string => text.replace(/\s+/g, ' ').replaceAll('|', '\\|');

function measured(before: number | undefined, after: number | undefined): string {
  if (before === undefined) return after === undefined ? '' : String(after);
  if (after === undefined) return String(before);
  if (!changed(before, after)) return String(after);
  const percent = before === 0 ? '' : ` (${(((after - before) / before) * 100).toFixed(1)}%)`;
  return `${String(before)} → ${String(after)}${percent}`;
}

const cells = (row: Row): string[] => {
  const of = (key: keyof Stats): string => measured(row.before?.[key], row.after?.[key]);
  return [cell(row.id), row.status, of('instructions'), of('sgprs'), of('vgprs')];
};

export const ROW_HEAD = ['entry', 'status', 'instructions', 'SGPRs', 'VGPRs'];

export function rowTable(rows: readonly Row[]): string {
  return table(ROW_HEAD, rows.map(cells));
}

export function unmeasuredTable(unmeasured: readonly Unmeasured[]): string {
  if (unmeasured.length === 0) return 'Every entry was measured.';
  return table(
    ['not measured', 'reason'],
    unmeasured.map((u) => [cell(u.id), cell(u.reason)]),
  );
}

export function publish(args: Args, markdown: string, data: unknown): void {
  console.log(markdown);
  const summary = process.env['GITHUB_STEP_SUMMARY'];
  if (summary !== undefined && summary !== '') appendFileSync(summary, `${markdown}\n`);
  if (args.json !== undefined) writeFileSync(args.json, `${JSON.stringify(data, null, 1)}\n`);
}
