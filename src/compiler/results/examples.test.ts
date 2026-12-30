import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';
import { compile } from '../ts/compile.js';
import { declarations, namesFrom } from '../explain/names.js';
import { compareFile } from './compare.js';
import { fileResults, type Computed } from './file-results.js';
import type { FileResults, FunctionRecord } from './record.js';
import { NEVER_TYPED, NOT_HELD } from './source.js';

const EXAMPLES = fileURLToPath(new URL('../../../examples/', import.meta.url));

const read = (path: string): string | undefined =>
  existsSync(path) && statSync(path).isFile() ? readFileSync(path, 'utf8') : undefined;

function shaderFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return shaderFiles(path);
    return entry.name.endsWith('.shade.ts') ? [path] : [];
  });
}

function computed(path: string): Computed {
  const compiled = compile(read(path)!, { fileName: path, readDocument: read });
  return fileResults(compiled.module, {
    file: relative(EXAMPLES, path),
    path,
    sources: new Map([[path, read(path)!]]),
    saved: false,
    nameOf: namesFrom(read),
    declarations,
    shown: (p) => relative(EXAMPLES, p),
    inputs: {},
    matched: { bindings: new Set(), invocations: new Set(), args: new Set() },
    problems: [],
  });
}

describe('typeshade results on each example', () => {
  const files = shaderFiles(EXAMPLES).sort();

  it('has examples to run', () => {
    expect(files.length).toBeGreaterThan(100);
  });

  for (const path of files)
    it(`compares ${relative(EXAMPLES, path)} with itself as all the same`, () => {
      const saved = JSON.parse(JSON.stringify(computed(path).record)) as FileResults;
      const nameOfRecord = (r: FunctionRecord): string => r.base ?? r.name;
      const ran = new Set(saved.functions.filter((r) => r.runs.length > 0).map(nameOfRecord));
      const unheld = saved.functions.filter(
        (r) => r.notChecked === NOT_HELD || r.notChecked === NEVER_TYPED,
      );
      expect(unheld.map(nameOfRecord).filter((name) => ran.has(name))).toEqual([]);
      const { differs, changed, added, gone } = compareFile(saved, computed(path));
      expect({ differs, changed, added, gone }).toEqual({
        differs: [],
        changed: [],
        added: [],
        gone: [],
      });
    }, 60_000);
});
