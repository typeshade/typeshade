import { readFileSync } from 'node:fs';
import path, { join, resolve } from 'node:path';
import { ts } from '../../src/compiler/ts/api/index.js';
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
): ts.CompilerOptions {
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

export function diagnosticsOf(
  root: string,
  files: readonly string[],
  options: ts.CompilerOptions,
): ts.Diagnostic[] {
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

export function fileKey(
  root: string,
  fileName: string,
  pathApi: Pick<typeof path, 'relative'> = path,
): string {
  return pathApi.relative(root, fileName).replace(/\\/g, '/');
}

export function countByFile(root: string, diagnostics: readonly ts.Diagnostic[]): FailingFiles {
  const counts: FailingFiles = {};
  for (const diagnostic of diagnostics) {
    const key =
      diagnostic.file === undefined ? '(no file)' : fileKey(root, diagnostic.file.fileName);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

export function entriesByClass(root: string): Map<EntryClass, Entry[]> {
  const groups = new Map<EntryClass, Entry[]>();
  for (const entry of readEntries(root)) {
    const entryClass = classOf(entry);
    groups.set(entryClass, [...(groups.get(entryClass) ?? []), entry]);
  }
  return groups;
}

export function measure(root: string): Record<Setting, FailingFiles> {
  const result = Object.fromEntries(
    SETTINGS.map((setting) => [setting, {} as FailingFiles]),
  ) as Record<Setting, FailingFiles>;
  for (const [entryClass, entries] of entriesByClass(root)) {
    for (const setting of SETTINGS) {
      const options = optionsFor(root, entryClass, setting);
      const all = diagnosticsOf(
        root,
        entries.map((entry) => entry.file),
        options,
      );
      const counts = countByFile(root, all);
      for (const [file, count] of Object.entries(counts)) {
        const target = result[setting];
        target[file] = Math.max(target[file] ?? 0, count);
      }
    }
  }
  return result;
}
