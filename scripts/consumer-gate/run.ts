import { readFileSync } from 'node:fs';
import path, { join } from 'node:path';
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
