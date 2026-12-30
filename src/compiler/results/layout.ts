import { RUNS, type Branch, type FunctionRecord } from './record.js';

export const NOT_PROOF =
  'The runs use trial inputs on the CPU. Equal results are no proof that every result is equal. ' +
  'A difference can come from an input that the application never gives.';

const NAMES_SHOWN = 6;

export const placeOf = (f: { readonly file: string; readonly line: number }): string =>
  `${f.file}:${String(f.line)}`;

export const plural = (n: number, word: string): string =>
  `${String(n)} ${word}${n === 1 ? '' : 's'}`;

export const countLine = (n: number, what: string): string => `${String(n).padStart(4)}  ${what}`;

export function namesLine(functions: readonly FunctionRecord[]): string {
  const shown = functions.slice(0, NAMES_SHOWN).map((f) => f.name);
  if (functions.length > NAMES_SHOWN) shown.push('...');
  return `      ${shown.join(', ')}`;
}

export function columns(
  rows: readonly (readonly string[])[],
  right: readonly number[] = [],
): string[] {
  const widths = rows[0]!.map((_, i) => Math.max(...rows.map((r) => r[i]!.length)));
  return rows.map((row) =>
    `  ${row
      .map((cell, i) => (right.includes(i) ? cell.padStart(widths[i]!) : cell.padEnd(widths[i]!)))
      .join('  ')}`.trimEnd(),
  );
}

export function placedBlock(
  title: string,
  rows: readonly (readonly [FunctionRecord, string])[],
): string | undefined {
  if (rows.length === 0) return undefined;
  const cells = rows.map(([f, note]) => [placeOf(f), f.name, note]);
  return [`  ${title}`, ...columns(cells)].join('\n');
}

export function notReachedBlock(branches: readonly Branch[]): string | undefined {
  if (branches.length === 0) return undefined;
  const lines = new Map<string, { file: string; name: string; lines: number[] }>();
  for (const b of branches) {
    const key = `${b.file}\0${b.name}`;
    const at = lines.get(key);
    if (at === undefined) lines.set(key, { file: b.file, name: b.name, lines: [b.line] });
    else at.lines.push(b.line);
  }
  const cells = [...lines.values()].map((g) => [`${g.file}:${g.lines.join(', ')}`, g.name]);
  return ['  not checked, because no run came here', ...columns(cells)].join('\n');
}

export function shortBlock(functions: readonly FunctionRecord[]): string | undefined {
  const given = (f: FunctionRecord): number => f.runs.filter((r) => r !== null).length;
  return placedBlock(
    `fewer than ${String(RUNS)} runs gave a result: the others failed, or the function reached the limit of its work`,
    functions.filter((f) => given(f) < RUNS).map((f) => [f, plural(given(f), 'run')]),
  );
}

export function comparedBlock(
  rows: readonly (readonly [FunctionRecord, number])[],
): string | undefined {
  return placedBlock(
    `fewer than ${String(RUNS)} runs compared: a run failed on both sides, or one side stopped at the limit of its work`,
    rows.map(([f, n]) => [f, plural(n, 'run')]),
  );
}
