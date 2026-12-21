import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PKG = join(dirname(fileURLToPath(import.meta.url)), '..');
const SURFACE = readFileSync(join(PKG, 'src', '__api__', 'surface.md'), 'utf8');

const TYPESHADE_IMPORT = /import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+'typescript(?:\/[\w/]+)?'/g;
const SURFACE_ROW = /^(src\/\S+)#(\S+) {2}\w+ {2}(.*)$/;

function typescriptNamesImportedBy(source: string): string[] {
  return [...source.matchAll(TYPESHADE_IMPORT)].flatMap((match) =>
    match[1]!
      .split(',')
      .map((specifier) => specifier.trim().replace(/^type\s+/, ''))
      .map((specifier) => specifier.split(/\s+as\s+/).pop()!)
      .filter((name) => name !== ''),
  );
}

function typescriptTypesOnSurface(
  surface: string,
  readHome: (home: string) => string | undefined,
): string[] {
  const found: string[] = [];
  for (const line of surface.split('\n')) {
    const row = SURFACE_ROW.exec(line);
    if (row === null) continue;
    const [, home, name, shape] = row;
    const source = readHome(home!);
    if (source === undefined) continue;
    for (const typescriptName of typescriptNamesImportedBy(source)) {
      const spelled = new RegExp(`(?<![\\w.$])${typescriptName}(?![\\w$])`);
      if (spelled.test(shape!)) found.push(`${home}#${name} names ${typescriptName}`);
    }
  }
  return found;
}

function readHomeFile(home: string): string | undefined {
  const path = join(PKG, home);
  return existsSync(path) ? readFileSync(path, 'utf8') : undefined;
}

describe('the public surface takes and returns no type of `typescript` (change 0198, Decision 8)', () => {
  it('names no type of `typescript` in any row of src/__api__/surface.md', () => {
    expect(typescriptTypesOnSurface(SURFACE, readHomeFile)).toEqual([]);
  });

  it('finds a row that takes a SourceFile the home file imports from typescript', () => {
    const row = 'src/a.ts#find  function  (sourceFile: SourceFile) => ExpressionStatement';
    const home = "import type { ExpressionStatement, SourceFile } from 'typescript/ast';";
    expect(typescriptTypesOnSurface(row, () => home)).toEqual([
      'src/a.ts#find names ExpressionStatement',
      'src/a.ts#find names SourceFile',
    ]);
  });

  it('finds a row that names a type imported under another name', () => {
    const row = 'src/a.ts#find  function  (node: TsNode) => boolean';
    const home = "import type { Node as TsNode } from 'typescript/ast';";
    expect(typescriptTypesOnSurface(row, () => home)).toEqual(['src/a.ts#find names TsNode']);
  });

  it('leaves a row alone whose type only shares a name with a longer word', () => {
    const row = 'src/a.ts#find  function  (text: string) => NodeCount';
    const home = "import type { Node } from 'typescript/ast';";
    expect(typescriptTypesOnSurface(row, () => home)).toEqual([]);
  });
});
