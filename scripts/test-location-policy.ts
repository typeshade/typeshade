import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path/posix';
import { join as joinNative, relative as relativeNative, sep as nativeSep } from 'node:path';

export const TEST_LOCATION_BASELINE_PATH = 'scripts/test-location-baseline.json';
export const TREES = ['src', 'scripts', 'examples'];

const TEST_SUFFIX = /\.(?:test|spec)\.ts$/;

export function isTestFile(path: string): boolean {
  return TEST_SUFFIX.test(path);
}

export function isSourceFile(path: string): boolean {
  return path.endsWith('.ts') && !path.endsWith('.d.ts') && !isTestFile(path);
}

export function misplacedTests(paths: readonly string[]): Record<string, string[]> {
  const sourcesByName = new Map<string, string[]>();
  for (const path of paths.filter(isSourceFile)) {
    const name = path.slice(path.lastIndexOf('/') + 1, -'.ts'.length);
    sourcesByName.set(name, [...(sourcesByName.get(name) ?? []), path]);
  }
  const misplaced: Record<string, string[]> = {};
  for (const path of paths.filter(isTestFile)) {
    const name = path.slice(path.lastIndexOf('/') + 1).replace(TEST_SUFFIX, '');
    const sources = sourcesByName.get(name) ?? [];
    if (sources.length === 0 || sources.includes(join(dirname(path), `${name}.ts`))) continue;
    misplaced[path] = [...sources].sort();
  }
  return misplaced;
}

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = joinNative(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === 'node_modules' || entry.name === 'dist' ? [] : walk(path);
    }
    return entry.name.endsWith('.ts') ? [path] : [];
  });
}

export function treeFiles(root: string): string[] {
  return TREES.flatMap((tree) => walk(joinNative(root, tree)))
    .map((path) => relativeNative(root, path).split(nativeSep).join('/'))
    .sort();
}

export function foundMisplaced(root: string): Record<string, string[]> {
  return misplacedTests(treeFiles(root));
}

export function readTestLocationBaseline(root: string): string[] {
  return JSON.parse(readFileSync(join(root, TEST_LOCATION_BASELINE_PATH), 'utf8')) as string[];
}
