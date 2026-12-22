import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const SCANNED = ['src', 'scripts', 'examples', 'journeys'];
const RULE =
  'Change 0198: import each TypeScript 7.1 name by itself from the subpath that defines it ' +
  "(typescript/ast, typescript/ast/is, typescript/ast/factory, typescript/sync, ...): no import of 'typescript', " +
  'no namespace or default import of a typescript subpath, and no module that re-exports typescript names.';

const SPECIFIER = String.raw`['"]typescript(?:\/[^'"]*)?['"]`;
const ROOT_IMPORT = new RegExp(
  String.raw`^\s*(?:import|export)\b[^;'"\x60]*\bfrom\s+['"]typescript['"]|^\s*import\s+['"]typescript['"]|^[^'"\x60\n]*\b(?:import|require)\s*\(\s*['"]typescript['"]\s*\)`,
  'm',
);
const NAMESPACE_IMPORT = new RegExp(
  String.raw`^\s*import\s+(?:type\s+)?\*\s+as\s+\w+\s+from\s+${SPECIFIER}|^\s*(?:export\s+)?import\s+(?:type\s+)?\w+\s*=\s*require\s*\(\s*${SPECIFIER}\s*\)`,
  'm',
);
const DEFAULT_IMPORT = new RegExp(
  String.raw`^\s*import\s+(?:type\s+)?\w+\s*(?:,[^;]*?)?\s+from\s+${SPECIFIER}`,
  'm',
);
const RE_EXPORT = new RegExp(
  String.raw`^\s*export\s+(?:type\s+)?(?:\*|\{[^}]*\})[^;]*?\bfrom\s+${SPECIFIER}`,
  'm',
);
const NAMED_IMPORT = new RegExp(
  String.raw`^\s*import\s+(?:type\s+)?\{([^}]*)\}\s*from\s+${SPECIFIER}`,
  'gm',
);
const LOCAL_EXPORT_LIST = /^\s*export\s+(?:type\s+)?\{([^}]*)\}(?!\s*from\b)/gm;

function namesOf(list: string, side: 'local' | 'imported'): string[] {
  return list
    .split(',')
    .map((entry) => entry.trim().replace(/^type\s+/, ''))
    .filter((entry) => entry.length > 0)
    .map((entry) => {
      const [imported, local = imported] = entry.split(/\s+as\s+/);
      return (side === 'local' ? local : imported)!.trim();
    });
}

function exportsImportedName(text: string): boolean {
  const imported = new Set(
    [...text.matchAll(NAMED_IMPORT)].flatMap((found) => namesOf(found[1]!, 'local')),
  );
  return [...text.matchAll(LOCAL_EXPORT_LIST)].some((found) =>
    namesOf(found[1]!, 'imported').some((name) => imported.has(name)),
  );
}

export function typescriptImportBreach(text: string): string | undefined {
  if (ROOT_IMPORT.test(text)) return "imports the root 'typescript'";
  if (NAMESPACE_IMPORT.test(text)) return 'imports a typescript subpath as a namespace';
  if (DEFAULT_IMPORT.test(text)) return 'imports the default of a typescript subpath';
  if (RE_EXPORT.test(text) || exportsImportedName(text)) return 're-exports typescript names';
  return undefined;
}

function sourceFiles(dir: string): string[] {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sourceFiles(path);
    return /\.[cm]?tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe('the TypeScript import policy', () => {
  it('names each breach of the rule and passes a named import of a subpath', () => {
    expect(typescriptImportBreach("import ts from 'typescript';")).toBe(
      "imports the root 'typescript'",
    );
    expect(typescriptImportBreach("import { version } from 'typescript';")).toBe(
      "imports the root 'typescript'",
    );
    expect(typescriptImportBreach("type T = typeof import('typescript');")).toBe(
      "imports the root 'typescript'",
    );
    expect(typescriptImportBreach("import * as ast from 'typescript/ast';")).toBe(
      'imports a typescript subpath as a namespace',
    );
    expect(typescriptImportBreach("import factory from 'typescript/ast/factory';")).toBe(
      'imports the default of a typescript subpath',
    );
    expect(typescriptImportBreach("export * from 'typescript/ast';")).toBe(
      're-exports typescript names',
    );
    expect(typescriptImportBreach("export { SyntaxKind } from 'typescript/ast';")).toBe(
      're-exports typescript names',
    );
    expect(typescriptImportBreach("import ts = require('typescript');")).toBe(
      "imports the root 'typescript'",
    );
    expect(typescriptImportBreach("import ast = require('typescript/ast');")).toBe(
      'imports a typescript subpath as a namespace',
    );
    expect(
      typescriptImportBreach(
        "import { SyntaxKind } from 'typescript/ast';\nexport { SyntaxKind };",
      ),
    ).toBe('re-exports typescript names');
    expect(
      typescriptImportBreach(
        "import type { Node as TsNode } from 'typescript/ast';\nexport type { TsNode as Node };",
      ),
    ).toBe('re-exports typescript names');
    expect(
      typescriptImportBreach(
        "import { SyntaxKind } from 'typescript/ast';\nconst kind = SyntaxKind.Block;\nexport { kind };",
      ),
    ).toBeUndefined();
    expect(typescriptImportBreach("import { SyntaxKind } from 'typescript/ast';")).toBeUndefined();
    expect(typescriptImportBreach("import type { Node } from 'typescript/ast';")).toBeUndefined();
    expect(typescriptImportBreach("import { API } from 'typescript/sync';")).toBeUndefined();
  });

  it('holds in every source file of src/, scripts/, examples/ and journeys/', () => {
    const breaches = SCANNED.flatMap((dir) => sourceFiles(join(ROOT, dir)))
      .map((path) => ({
        path: relative(ROOT, path),
        breach: typescriptImportBreach(readFileSync(path, 'utf8')),
      }))
      .filter((found) => found.breach !== undefined)
      .map((found) => `${found.path}: ${found.breach}`);
    expect(breaches, RULE).toEqual([]);
  });
});
