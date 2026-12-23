import type { Statement } from 'typescript/ast';
import { assembleFrom } from './assemble.js';
import type { Analysis, Assembly } from './assemble.js';
import { declaresBinding } from './statements.js';
import type { ProgramFile } from './types.js';

export interface LayoutStatement {
  readonly start: number;
  readonly end: number;
  readonly held: boolean;
  readonly at: number;
}

export interface LayoutFile {
  readonly aloneName: string;
  readonly aloneText: string;
  readonly statements: readonly LayoutStatement[];
}

export function layoutFilesOf(analysis: Analysis, program: Assembly): LayoutFile[] {
  const { link, units } = analysis;
  const held = program.text.bindingSpans;
  return link.files.slice(1).flatMap((file) => {
    const declared = units.units
      .filter((u) => u.file === file && declaresBinding(u.stmt))
      .map((u) => u.stmt);
    if (!declared.some((s) => held.has(s)) || declared.every((s) => held.has(s))) return [];
    return [layoutFileOf(analysis, file, declared, held)];
  });
}

function layoutFileOf(
  analysis: Analysis,
  file: ProgramFile,
  declared: readonly Statement[],
  held: Assembly['text']['bindingSpans'],
): LayoutFile {
  const files = [file, ...analysis.link.files.filter((f) => f !== file)];
  const alone = assembleFrom(analysis, files, [file], [], []).text;
  const lastFirst = [...declared].reverse();
  let after = held.get(lastFirst.find((s) => held.has(s))!)!.end;
  const statements: LayoutStatement[] = [];
  for (const stmt of lastFirst) {
    const span = held.get(stmt);
    if (span !== undefined) after = span.start;
    const aloneSpan = alone.bindingSpans.get(stmt);
    if (aloneSpan !== undefined) {
      statements.push({ ...aloneSpan, held: span !== undefined, at: after });
    }
  }
  return {
    aloneName: `${file.name}.layout.ts`,
    aloneText: alone.source,
    statements: statements.reverse(),
  };
}
