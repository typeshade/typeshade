import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export type EntryClass = 'dom' | 'plain';

export const CLASS_CONFIG: Record<EntryClass, string> = {
  dom: 'tsconfig.consumer-dom.json',
  plain: 'tsconfig.consumer.json',
};

export const ENTRY_CLASS: Record<string, EntryClass> = {
  '.': 'dom',
  './runtime': 'dom',
  './runtime/internal': 'dom',
  './algorithms': 'dom',
  './random': 'dom',
  './examples': 'dom',
  './cli': 'dom',
  './compiler': 'plain',
  './core/ir': 'plain',
  './emit': 'plain',
  './emit-prod': 'plain',
  './debug': 'plain',
  './dev': 'plain',
  './compute': 'plain',
  './fuse': 'plain',
  './vite': 'plain',
  './wasm': 'dom',
  './language-service': 'plain',
};

export const SKIPPED_EXPORTS: readonly string[] = ['./shade'];

export interface Entry {
  readonly name: string;
  readonly file: string;
}

type ExportValue = string | Record<string, string>;

export function readEntries(root: string): Entry[] {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
    exports: Record<string, ExportValue>;
  };
  const entries: Entry[] = [];
  for (const [name, value] of Object.entries(pkg.exports)) {
    if (SKIPPED_EXPORTS.includes(name)) continue;
    const target = typeof value === 'string' ? value : value['default'];
    if (target === undefined) throw new Error(`export ${name} has no default condition`);
    entries.push({ name, file: target.replace(/^\.\//, '') });
  }
  return entries;
}

export function classOf(entry: Entry): EntryClass {
  const entryClass = ENTRY_CLASS[entry.name];
  if (entryClass === undefined) {
    throw new Error(
      `export ${entry.name} has no row in ENTRY_CLASS of scripts/consumer-gate/entries.ts`,
    );
  }
  return entryClass;
}
