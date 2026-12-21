import { readFileSync } from 'node:fs';
<<<<<<< HEAD
import path, { join, resolve } from 'node:path';
import type { CompilerOptions, Diagnostic } from 'typescript/sync';
=======
import path, { join } from 'node:path';
import { ts } from '../../src/compiler/ts/api/index.js';
>>>>>>> origin/claude/ts71-t5
import { CLASS_CONFIG, classOf, readEntries, type Entry, type EntryClass } from './entries.js';

export const RATCHETED_OPTIONS = [
  'noUncheckedIndexedAccess',
  'exactOptionalPropertyTypes',
  'noPropertyAccessFromIndexSignature',
] as const;

export type RatchetedOption = (typeof RATCHETED_OPTIONS)[number];
export type Setting = 'strict' | RatchetedOption;
export const SETTINGS: readonly Setting[] = ['strict', ...RATCHETED_OPTIONS];

export type FailingFiles = Record<string, number>;

export function optionsFor(
  root: string,
  entryClass: EntryClass,
  setting: Setting,
): CompilerOptions {
  const path = join(root, CLASS_CONFIG[entryClass]);
  const raw = ts.parseConfigFileTextToJson(path, readFileSync(path, 'utf8'));
  if (raw.error !== undefined)
    throw new Error(ts.flattenDiagnosticMessageText(raw.error.messageText, '\n'));
  const json = (raw.config as { compilerOptions: Record<string, unknown> }).compilerOptions;
  const adjusted: Record<string, unknown> = { ...json };
  for (const option of RATCHETED_OPTIONS) adjusted[option] = option === setting;
  const converted = ts.convertCompilerOptionsFromJson(adjusted, root, path);
  if (converted.errors.length > 0) {
    throw new Error(
      converted.errors.map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n')).join('\n'),
    );
  }
  return converted.options;
}

<<<<<<< HEAD
export function diagnosticsOf(
  root: string,
  files: readonly string[],
  options: CompilerOptions,
): Diagnostic[] {
  const program = ts.createProgram({
    rootNames: files.map((file) => resolve(root, file)),
    options,
  });
  return [
    ...program.getOptionsDiagnostics(),
    ...program.getGlobalDiagnostics(),
    ...program.getSyntacticDiagnostics(),
    ...program.getSemanticDiagnostics(),
  ];
}

=======
>>>>>>> origin/claude/ts71-t5
export function fileKey(
  root: string,
  fileName: string,
  pathApi: Pick<typeof path, 'relative'> = path,
): string {
  return pathApi.relative(root, fileName).replace(/\\/g, '/');
}

<<<<<<< HEAD
export function countByFile(root: string, diagnostics: readonly Diagnostic[]): FailingFiles {
  const counts: FailingFiles = {};
  for (const diagnostic of diagnostics) {
    const key =
      diagnostic.file === undefined ? '(no file)' : fileKey(root, diagnostic.file.fileName);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

=======
>>>>>>> origin/claude/ts71-t5
export function entriesByClass(root: string): Map<EntryClass, Entry[]> {
  const groups = new Map<EntryClass, Entry[]>();
  for (const entry of readEntries(root)) {
    const entryClass = classOf(entry);
    groups.set(entryClass, [...(groups.get(entryClass) ?? []), entry]);
  }
  return groups;
}
