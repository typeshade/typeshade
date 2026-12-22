import { gzipSync } from 'node:zlib';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ParityCorpus } from './types.js';

export const VALUE_TABLE_FILE = 'values.json.gz';
export const DATA_DIRECTORY = 'data';

export const packJson = (value: unknown): Buffer => gzipSync(JSON.stringify(value), { level: 9 });

export const fileNameOf = (id: string): string => `${id.split('/').join('__')}.json.gz`;

export function writeCorpus(directory: string, corpus: ParityCorpus): void {
  const data = join(directory, DATA_DIRECTORY);
  mkdirSync(data, { recursive: true });
  for (const name of readdirSync(data)) rmSync(join(data, name));
  for (const source of corpus.sources) {
    writeFileSync(join(data, fileNameOf(source.id)), packJson(source));
  }
  writeFileSync(join(data, VALUE_TABLE_FILE), packJson(corpus.valueTable));
}
