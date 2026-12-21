import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { FP64, MOCKS, NO_INLINING, NO_INLINING_MOCKS } from '../scripts/test-groups.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TREES = ['src', 'scripts', 'examples'];
const MOCKING = new Map([
  ['vitest', new Map([['vi', new Set(['mock', 'doMock'])]])],
  [
    'bun:test',
    new Map([
      ['vi', new Set(['mock', 'doMock'])],
      ['mock', new Set(['module'])],
    ]),
  ],
]);

function testFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : testFiles(path);
    return entry.name.endsWith('.test.ts') ? [path] : [];
  });
}

function mockingNames(source: ts.SourceFile): Map<string, Set<string>> {
  const names = new Map<string, Set<string>>();
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    if (!ts.isStringLiteral(statement.moduleSpecifier)) continue;
    const wanted = MOCKING.get(statement.moduleSpecifier.text);
    const bindings = statement.importClause?.namedBindings;
    if (wanted === undefined || bindings === undefined || !ts.isNamedImports(bindings)) continue;
    for (const element of bindings.elements) {
      const members = wanted.get((element.propertyName ?? element.name).text);
      if (members !== undefined) names.set(element.name.text, members);
    }
  }
  return names;
}

export function callsViMock(path: string, text: string): boolean {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const names = mockingNames(source);
  let found = false;
  const visit = (node: ts.Node): void => {
    if (found) return;
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      names.get(node.expression.expression.text)?.has(node.expression.name.text)
    ) {
      found = true;
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

const files = TREES.flatMap((tree) => testFiles(join(ROOT, tree)))
  .map((path) => relative(ROOT, path).split(sep).join('/'))
  .sort();

describe('a test file that mocks a module runs in an isolated group (scripts/test-groups.ts, MOCKS)', () => {
  const calling = files.filter((path) => callsViMock(path, readFileSync(join(ROOT, path), 'utf8')));

  it('lists every file that calls vi.mock, vi.doMock or mock.module in MOCKS', () => {
    const missing = calling.filter((path) => !MOCKS.includes(path));
    expect(
      missing,
      `${missing.join(', ')} call vi.mock, vi.doMock or mock.module outside an isolated group: a mock takes effect only for a module that the worker loads after it, and the shared project reuses modules (CLAUDE.md, A test leaves the worker as it found it). List each file in MOCKS of scripts/test-groups.ts.`,
    ).toEqual([]);
  });

  it('lists in MOCKS only files that exist and call vi.mock, vi.doMock or mock.module', () => {
    const stale = MOCKS.filter((path) => !calling.includes(path));
    expect(
      stale,
      `${stale.join(', ')} are in MOCKS of scripts/test-groups.ts and do not exist or call neither vi.mock nor vi.doMock (CLAUDE.md, A test leaves the worker as it found it). Remove each entry.`,
    ).toEqual([]);
  });

  it('puts each test file in one group', () => {
    const lists = [MOCKS, FP64, NO_INLINING];
    const all = lists.flat();
    expect(
      all.filter((path, index) => all.indexOf(path) !== index),
      'Each file is in more than one of MOCKS, FP64 and NO_INLINING of scripts/test-groups.ts, so it ' +
        'would run in two groups. Keep each file in one list and remove it from the others.',
    ).toEqual([]);
    expect(
      all.filter((path) => !files.includes(path)),
      'Each file is in MOCKS, FP64 or NO_INLINING of scripts/test-groups.ts and is not a test file of ' +
        'src, scripts or examples. Fix the path, or remove the entry.',
    ).toEqual([]);
    expect(
      NO_INLINING_MOCKS.filter((path) => !MOCKS.includes(path)),
      'Each file is in NO_INLINING_MOCKS of scripts/test-groups.ts and not in MOCKS. Add the file to ' +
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
