import { readFileSync } from 'node:fs';
import path, { join } from 'node:path';
import { flattenDiagnosticMessage } from 'typescript/sync';
import type { CompilerOptions, Diagnostic } from 'typescript/sync';
import { withSharedApi } from '../../src/compiler/ts/program/session.js';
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

const NO_INPUT_FILES = 18002;

const reasonsOf = (diagnostics: readonly Diagnostic[]): string =>
  diagnostics.map((diagnostic) => flattenDiagnosticMessage(diagnostic, '\n')).join('\n');

export function optionsFor(
  root: string,
  entryClass: EntryClass,
  setting: Setting,
): CompilerOptions {
  const configFileName = join(root, CLASS_CONFIG[entryClass]);
  return withSharedApi((api) => {
    const read = api.parseConfigFileTextToJson(
      configFileName,
      readFileSync(configFileName, 'utf8'),
    );
    if (read.error !== undefined) throw new Error(reasonsOf([read.error]));
    const json = (read.config as { compilerOptions: Record<string, unknown> }).compilerOptions;
    const adjusted: Record<string, unknown> = { ...json };
    for (const option of RATCHETED_OPTIONS) adjusted[option] = option === setting;
    const parsed = api.parseJsonConfigFileContent(
      { compilerOptions: adjusted, files: [] },
      { configFileName },
    );
    const errors = parsed.errors.filter((error) => error.code !== NO_INPUT_FILES);
    if (errors.length > 0) throw new Error(reasonsOf(errors));
    return parsed.options;
  });
}

export function fileKey(
  root: string,
  fileName: string,
  pathApi: Pick<typeof path, 'relative'> = path,
): string {
  return pathApi.relative(root, fileName).replace(/\\/g, '/');
}

export function entriesByClass(root: string): Map<EntryClass, Entry[]> {
  const groups = new Map<EntryClass, Entry[]>();
  for (const entry of readEntries(root)) {
    const entryClass = classOf(entry);
    groups.set(entryClass, [...(groups.get(entryClass) ?? []), entry]);
  }
  return groups;
}
