import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Node, SourceFile } from 'typescript/ast';
import {
  isCallExpression,
  isIdentifier,
  isImportDeclaration,
  isNamedImports,
  isPropertyAccessExpression,
  isStringLiteral,
} from 'typescript/ast/is';
import { parseSourceFile } from './compiler/ts/program/source-file.js';
import { describe, expect, it } from 'vitest';
import { FP64, MOCKS, NO_INLINING, NO_INLINING_MOCKS } from '../vitest.config.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TREES = ['src', 'scripts', 'examples'];
const MOCK_CALLS = new Set(['mock', 'doMock']);

function testFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : testFiles(path);
    return entry.name.endsWith('.test.ts') ? [path] : [];
  });
}

function viNames(source: SourceFile): Set<string> {
  const names = new Set<string>();
  for (const statement of source.statements) {
    if (!isImportDeclaration(statement)) continue;
    if (!isStringLiteral(statement.moduleSpecifier)) continue;
    if (statement.moduleSpecifier.text !== 'vitest') continue;
    const bindings = statement.importClause?.namedBindings;
    if (bindings === undefined || !isNamedImports(bindings)) continue;
    for (const element of bindings.elements) {
      if ((element.propertyName ?? element.name).text === 'vi') names.add(element.name.text);
    }
  }
  return names;
}

export function callsViMock(path: string, text: string): boolean {
  const source = parseSourceFile(path, text);
  const names = viNames(source);
  let found = false;
  const visit = (node: Node): void => {
    if (found) return;
    if (
      isCallExpression(node) &&
      isPropertyAccessExpression(node.expression) &&
      isIdentifier(node.expression.expression) &&
      names.has(node.expression.expression.text) &&
      MOCK_CALLS.has(node.expression.name.text)
    ) {
      found = true;
      return;
    }
    node.forEachChild(visit);
  };
  visit(source);
  return found;
}

const files = TREES.flatMap((tree) => testFiles(join(ROOT, tree)))
  .map((path) => relative(ROOT, path).split(sep).join('/'))
  .sort();

describe('a test file that mocks a module runs in an isolated project (vitest.config.ts, MOCKS)', () => {
  const calling = files.filter((path) => callsViMock(path, readFileSync(join(ROOT, path), 'utf8')));

  it('lists every file that calls vi.mock or vi.doMock in MOCKS', () => {
    const missing = calling.filter((path) => !MOCKS.includes(path));
    expect(
      missing,
      `${missing.join(', ')} call vi.mock or vi.doMock outside an isolated project: a mock takes effect only for a module that the worker loads after it, and the shared project reuses modules (CLAUDE.md, A test leaves the worker as it found it). List each file in MOCKS of vitest.config.ts.`,
    ).toEqual([]);
  });

  it('lists in MOCKS only files that exist and call vi.mock or vi.doMock', () => {
    const stale = MOCKS.filter((path) => !calling.includes(path));
    expect(
      stale,
      `${stale.join(', ')} are in MOCKS of vitest.config.ts and do not exist or call neither vi.mock nor vi.doMock (CLAUDE.md, A test leaves the worker as it found it). Remove each entry.`,
    ).toEqual([]);
  });

  it('puts each test file in one project', () => {
    const lists = [MOCKS, FP64, NO_INLINING];
    const all = lists.flat();
    expect(
      all.filter((path, index) => all.indexOf(path) !== index),
      'Each file is in more than one of MOCKS, FP64 and NO_INLINING of vitest.config.ts, so it ' +
        'would run in two projects. Keep each file in one list and remove it from the others.',
    ).toEqual([]);
    expect(
      all.filter((path) => !files.includes(path)),
      'Each file is in MOCKS, FP64 or NO_INLINING of vitest.config.ts and is not a test file of ' +
        'src, scripts or examples. Fix the path, or remove the entry.',
    ).toEqual([]);
    expect(
      NO_INLINING_MOCKS.filter((path) => !MOCKS.includes(path)),
      'Each file is in NO_INLINING_MOCKS of vitest.config.ts and not in MOCKS. Add the file to ' +
        'MOCKS, or remove it from NO_INLINING_MOCKS.',
    ).toEqual([]);
  });

  it('does not fire on a fixture string, a hoisted value or an unrelated mock', () => {
    const fixture = 'const text = "vi.mock(\'x\');";\n';
    const hoisted = "import { vi } from 'vitest';\nconst a = vi.hoisted(() => 1);\n";
    const other = "const vi = { mock() {} };\nvi.mock('x');\n";
    expect(callsViMock('a.test.ts', fixture)).toBe(false);
    expect(callsViMock('a.test.ts', hoisted)).toBe(false);
    expect(callsViMock('a.test.ts', other)).toBe(false);
  });

  it('fires on vi.mock, vi.doMock and a renamed vi', () => {
    expect(callsViMock('a.test.ts', "import { vi } from 'vitest';\nvi.mock('x');\n")).toBe(true);
    expect(callsViMock('a.test.ts', "import { vi } from 'vitest';\nawait vi.doMock('x');\n")).toBe(
      true,
    );
    expect(callsViMock('a.test.ts', "import { vi as v } from 'vitest';\nv.mock('x');\n")).toBe(
      true,
    );
  });
});
