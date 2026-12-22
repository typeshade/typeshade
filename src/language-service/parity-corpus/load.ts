import { readFileSync, readdirSync, statSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VALUE_TABLE_FILE, DATA_DIRECTORY } from './write.js';
import type { ValueTable, ParityCorpus, SourceCapture } from './types.js';

export const CORPUS_DIRECTORY = dirname(fileURLToPath(import.meta.url));

const unpackJson = (bytes: Buffer): unknown => JSON.parse(gunzipSync(bytes).toString('utf8'));

export function corpusBytes(directory: string = CORPUS_DIRECTORY): number {
  const data = join(directory, DATA_DIRECTORY);
  return readdirSync(data).reduce((sum, name) => sum + statSync(join(data, name)).size, 0);
}

export function loadCorpus(directory: string = CORPUS_DIRECTORY): ParityCorpus {
  const data = join(directory, DATA_DIRECTORY);
  const sources: SourceCapture[] = [];
  for (const name of readdirSync(data).sort()) {
    if (name === VALUE_TABLE_FILE) continue;
    sources.push(unpackJson(readFileSync(join(data, name))) as SourceCapture);
  }
  const valueTable = unpackJson(readFileSync(join(data, VALUE_TABLE_FILE))) as ValueTable;
  return { sources, valueTable };
}
