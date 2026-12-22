import { describe, expect, it } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PKG = join(dirname(fileURLToPath(import.meta.url)), '..');
const SURFACE = readFileSync(join(PKG, 'src', '__api__', 'surface.md'), 'utf8');

const TYPESCRIPT_MODULE = String.raw`'typescript(?:\/[\w/]+)?'`;
const NAMED_IMPORT = new RegExp(
  String.raw`import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+${TYPESCRIPT_MODULE}`,
  'g',
);
const NAMESPACE_IMPORT = new RegExp(
  String.raw`import\s+(?:type\s+)?(?:\*\s+as\s+(\w+)|(\w+))\s+from\s+${TYPESCRIPT_MODULE}`,
  'g',
);
const SURFACE_ROW = /^(src\/\S+)#(\S+) {2}\w+ {2}(.*)$/;
const RELATIVE_IMPORT = /import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+'(\.[^']*)'/g;

function specifierNames(list: string): { imported: string; local: string }[] {
  return list
    .split(',')
    .map((specifier) => specifier.trim().replace(/^type\s+/, ''))
    .filter((specifier) => specifier !== '')
    .map((specifier) => {
      const [imported, local] = specifier.split(/\s+as\s+/);
      return { imported: imported!, local: local ?? imported! };
    });
}

function spelled(shape: string, name: string): boolean {
  return new RegExp(String.raw`(?<![\w.$])${name}(?![\w$])`).test(shape);
}

function namespaceUses(source: string, shape: string): string[] {
  return [...source.matchAll(NAMESPACE_IMPORT)]
    .map((match) => match[1] ?? match[2]!)
    .filter((namespace) => new RegExp(String.raw`(?<![\w$])${namespace}\.[A-Za-z_]`).test(shape));
}

function typescriptNamesOf(
  source: string,
  home: string,
  readHome: (home: string) => string | undefined,
  seen: Set<string>,
): string[] {
  if (seen.has(home)) return [];
  seen.add(home);
  const direct = [...source.matchAll(NAMED_IMPORT)].flatMap((match) =>
    specifierNames(match[1]!).map((specifier) => specifier.local),
  );
  const reexported = [...source.matchAll(RELATIVE_IMPORT)].flatMap((match) => {
    const target = join(dirname(home), match[2]!.replace(/\.js$/, '.ts')).split('\\').join('/');
    const text = readHome(target);
    if (text === undefined) return [];
    const inTarget = new Set(typescriptNamesOf(text, target, readHome, seen));
    return specifierNames(match[1]!)
      .filter((specifier) => inTarget.has(specifier.imported))
      .map((specifier) => specifier.local);
  });
  const declaredHere = [...source.matchAll(/export\s+(?:type|interface)\s+(\w+)/g)].map(
    (match) => match[1]!,
  );
  return [...direct, ...reexported].filter((name) => !declaredHere.includes(name));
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
    for (const typescriptName of typescriptNamesOf(source, home!, readHome, new Set())) {
      if (spelled(shape!, typescriptName)) found.push(`${home}#${name} names ${typescriptName}`);
    }
    for (const namespace of namespaceUses(source, shape!)) {
      found.push(`${home}#${name} names ${namespace}.*`);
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

  it('finds a row that names a member of a namespace import', () => {
    const row = 'src/a.ts#find  function  (node: ts.Node) => boolean';
    const home = "import * as ts from 'typescript';";
    expect(typescriptTypesOnSurface(row, () => home)).toEqual(['src/a.ts#find names ts.*']);
  });

  it('finds a row whose type another file of the repository imports from typescript', () => {
    const row = 'src/a.ts#find  function  (file: SourceFile) => boolean';
    const files: Record<string, string> = {
      'src/a.ts': "import type { SourceFile } from './b.js';",
      'src/b.ts': "import type { SourceFile } from 'typescript/ast';",
    };
    expect(typescriptTypesOnSurface(row, (home) => files[home])).toEqual([
      'src/a.ts#find names SourceFile',
    ]);
  });

  it('leaves a row alone whose type only shares a name with a longer word', () => {
    const row = 'src/a.ts#find  function  (text: string) => NodeCount';
    const home = "import type { Node } from 'typescript/ast';";
    expect(typescriptTypesOnSurface(row, () => home)).toEqual([]);
  });
});
