import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('../../../', import.meta.url));
const ADAPTER = ['compiler', 'ts', 'api'].join(sep) + sep;
const TYPESCRIPT_IMPORT =
  /^\s*(?:import|export)\b[^;]*?\bfrom\s+['"]typescript(?:\/[^'"]*)?['"]|\bimport\(\s*['"]typescript(?:\/[^'"]*)?['"]\s*\)|\bvi\.(?:do)?[mM]ock\(\s*['"]typescript(?:\/[^'"]*)?['"]/m;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sourceFiles(path);
    return entry.name.endsWith('.ts') ? [path] : [];
  });
}

export function importsTypescript(text: string): boolean {
  return TYPESCRIPT_IMPORT.test(text);
}

describe('the TypeScript import policy', () => {
  it('finds an import of typescript and passes an import of the adapter', () => {
    expect(importsTypescript("import ts from 'typescript';")).toBe(true);
    expect(importsTypescript("import { SyntaxKind } from 'typescript/ast';")).toBe(true);
    expect(importsTypescript("type T = typeof import('typescript');")).toBe(true);
    expect(importsTypescript("vi.mock('typescript', () => ({}));")).toBe(true);
    expect(importsTypescript("import { ts } from '../compiler/ts/api/index.js';")).toBe(false);
    expect(importsTypescript("const fixture = `x`; // 'typescript'")).toBe(false);
  });

  it('keeps every import of typescript in src/ inside src/compiler/ts/api/', () => {
    const offenders = sourceFiles(SRC)
      .map((path) => relative(SRC, path))
      .filter((path) => !path.startsWith(ADAPTER))
      .filter((path) => importsTypescript(readFileSync(join(SRC, path), 'utf8')));
    expect(offenders).toEqual([]);
  });
});
