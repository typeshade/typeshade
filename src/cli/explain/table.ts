export interface Column {
  readonly title: string;
  readonly align: 'left' | 'right';
}

export function table(
  columns: readonly Column[],
  rows: readonly (readonly string[])[],
): readonly string[] {
  const widths = columns.map((c, i) => Math.max(c.title.length, ...rows.map((r) => r[i]!.length)));
  const line = (cells: readonly string[]): string =>
    `  ${cells
      .map((cell, i) =>
        columns[i]!.align === 'left' ? cell.padEnd(widths[i]!) : cell.padStart(widths[i]!),
      )
      .join('  ')}`.trimEnd();
  return [line(columns.map((c) => c.title)), ...rows.map(line)];
}
