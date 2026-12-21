import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const SCANNED = ['src', 'scripts', 'examples', 'journeys'];
const RULE =
  'Change 0198: import each TypeScript 7.1 name by itself from the subpath that defines it ' +
  "(typescript/ast, typescript/ast/is, typescript/ast/factory, typescript/sync, ...): no import of 'typescript', " +
  'no namespace or default import of a typescript subpath, and no module that re-exports typescript names.';

const SPECIFIER = String.raw`['"]typescript(?:\/[^'"]*)?['"]`;
const ROOT_IMPORT = new RegExp(
  String.raw`^\s*(?:import|export)\b[^;'"\x60]*\bfrom\s+['"]typescript['"]|^\s*import\s+['"]typescript['"]|^[^'"\x60\n]*\bimport\s*\(\s*['"]typescript['"]\s*\)`,
  'm',
);
const NAMESPACE_IMPORT = new RegExp(
  String.raw`^\s*import\s+(?:type\s+)?\*\s+as\s+\w+\s+from\s+${SPECIFIER}`,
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

export function typescriptImportBreach(text: string): string | undefined {
  if (ROOT_IMPORT.test(text)) return "imports the root 'typescript'";
  if (NAMESPACE_IMPORT.test(text)) return 'imports a typescript subpath as a namespace';
  if (DEFAULT_IMPORT.test(text)) return 'imports the default of a typescript subpath';
  if (RE_EXPORT.test(text)) return 're-exports typescript names';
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
