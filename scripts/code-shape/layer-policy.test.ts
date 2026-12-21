import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';
import { forbiddenImports } from './forbidden-imports.js';

const SRC = fileURLToPath(new URL('../../src/', import.meta.url));

const KNOWN: readonly string[] = [];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') ? [path] : [];
  });
}

describe('a directory of src/ imports only the layers below it', () => {
  const found = sourceFiles(SRC)
    .map((path) => relative(SRC, path).split(sep).join('/'))
    .flatMap((path) => forbiddenImports(path, readFileSync(join(SRC, path), 'utf8')))
    .sort();

  it('no source file gains an import against the layer order', () => {
    const added = found.filter((edge) => !KNOWN.includes(edge));
    expect(
      added,
      'Each line is `importer -> imported`, and the import goes against the layer order of ' +
        'scripts/code-shape/layer-order.json (CLAUDE.md, Merging, internal ' +
        'cleanup). Move the code that both sides need into the lower layer, or move the ' +
        'importer into the layer its imports belong to. Do not add the edge to KNOWN in ' +
        'scripts/code-shape/layer-policy.test.ts.',
    ).toEqual([]);
  });

  it('KNOWN lists no import that is gone', () => {
    const gone = KNOWN.filter((edge) => !found.includes(edge));
    expect(
      gone,
      'Each edge is in KNOWN of scripts/code-shape/layer-policy.test.ts and the import is gone. ' +
        'Remove each of these lines from KNOWN: the list only shrinks.',
    ).toEqual([]);
  });

  it('sees an import against the order, and spares one along it', () => {
    const up = "import { compile } from '../compiler/ts/compile.js';";
    const down = "import type { Module } from '../core/ir/nodes.js';";
    expect(forbiddenImports('core/x.ts', up)).toEqual(['core/x.ts -> compiler/ts/compile.ts']);
    expect(forbiddenImports('compiler/x.ts', down)).toEqual([]);
    expect(forbiddenImports('index.ts', up)).toEqual([]);
  });
});
