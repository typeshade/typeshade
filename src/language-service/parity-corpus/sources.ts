import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { ParitySource } from './types.js';

export const EXAMPLES_PREFIX = '/ex/';
export const FIXTURE_PREFIX = '/fx/';
export const FIXTURE_SUFFIX = '-fixtures.ts';
const DIRECTIVE = 'use typeshade';
const MIN_SOURCE_LENGTH = 40;

function walk(directory: string, found: string[]): string[] {
  for (const name of readdirSync(directory).sort()) {
    if (name === 'node_modules' || name.startsWith('__')) continue;
    const path = join(directory, name);
    if (statSync(path).isDirectory()) walk(path, found);
    else if (name.endsWith('.shade.ts')) found.push(path);
  }
  return found;
}

export function exampleFiles(root: string): string[] {
  const base = join(root, 'examples');
  return walk(base, []).map((path) => relative(base, path).split('\\').join('/'));
}

export function diskReader(root: string): (uri: string) => string | undefined {
  return (uri) => {
    if (!uri.startsWith(EXAMPLES_PREFIX)) return undefined;
    try {
      return readFileSync(join(root, 'examples', uri.slice(EXAMPLES_PREFIX.length)), 'utf8');
    } catch {
      return undefined;
    }
  };
}

function importCount(text: string): number {
  return (text.match(/^\s*import\s/gm) ?? []).length;
}

export function fullIdentifierExamples(
  root: string,
  files: readonly string[],
): ReadonlySet<string> {
  const rows = files.map((file) => {
    const text = readFileSync(join(root, 'examples', file), 'utf8');
    return { file, size: text.length, imports: importCount(text) };
  });
  const largest = [...rows]
    .sort((a, b) => b.size - a.size || a.file.localeCompare(b.file))
    .slice(0, 4);
  const taken = new Set(largest.map((r) => r.file));
  const importing = rows
    .filter((r) => !taken.has(r.file))
    .sort((a, b) => b.imports - a.imports || a.file.localeCompare(b.file))
    .slice(0, 4);
  return new Set([...largest, ...importing].map((r) => r.file));
}

export function exampleSources(root: string): ParitySource[] {
  const files = exampleFiles(root);
  const full = fullIdentifierExamples(root, files);
  return files.map((file) => ({
    id: `example/${file}`,
    kind: 'example',
    documents: [
      {
        uri: EXAMPLES_PREFIX + file,
        text: readFileSync(join(root, 'examples', file), 'utf8'),
      },
    ],
    readable: {},
    fullIdentifiers: full.has(file),
  }));
}

export function fixtureFiles(root: string): string[] {
  const directory = join(root, 'src', 'language-service');
  return readdirSync(directory)
    .filter((name) => name.endsWith(FIXTURE_SUFFIX))
    .sort();
}

const isSource = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length >= MIN_SOURCE_LENGTH &&
  (value.includes(DIRECTIVE) ||
    (value.includes('\n') && /\b(export|function|interface|class)\b/.test(value)));

function projectOf(value: unknown): Record<string, string> | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const entries = Object.entries(value);
  if (entries.length === 0 || !entries.every(([, v]) => typeof v === 'string')) return undefined;
  return entries.some(([, v]) => isSource(v)) ? (value as Record<string, string>) : undefined;
}

export async function fixtureSources(root: string): Promise<ParitySource[]> {
  const sources: ParitySource[] = [];
  for (const file of fixtureFiles(root)) {
    const stem = file.slice(0, -FIXTURE_SUFFIX.length);
    const module = (await import(
      pathToFileURL(join(root, 'src', 'language-service', file)).href
    )) as Record<string, unknown>;
    for (const [name, value] of Object.entries(module).sort(([a], [b]) => a.localeCompare(b))) {
      const id = `fixture/${stem}/${name}`;
      if (isSource(value)) {
        sources.push({
          id,
          kind: 'fixture',
          documents: [{ uri: `${FIXTURE_PREFIX}${stem}/${name}.shade.ts`, text: value }],
          readable: {},
          fullIdentifiers: true,
        });
        continue;
      }
      const project = projectOf(value);
      if (project === undefined) continue;
      sources.push({
        id,
        kind: 'fixture',
        documents: Object.entries(project).map(([uri, text]) => ({ uri, text })),
        readable: {},
        fullIdentifiers: true,
      });
    }
  }
  return sources;
}
