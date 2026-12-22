import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Node, SourceFile } from 'typescript/ast';
import {
  isCallExpression,
  isIdentifier,
  isImportDeclaration,
  isNamespaceImport,
  isPropertyAccessExpression,
  isStringLiteral,
} from 'typescript/ast/is';
import { parseSourceFile } from '../src/compiler/ts/program/source-file.js';
import { describe, expect, it } from 'bun:test';
import { testFiles } from './test-inventory.js';
import { FP64, MOCKS, NO_INLINING, NO_INLINING_MOCKS, NODE } from './test-groups.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const VITEST_MOCKS = new Set(['mock', 'doMock']);
const RESETS = 'resetModules';
const MOCKING = new Map<string, Map<string, { object: string; members: Set<string> }>>([
  ['vitest', new Map([['vi', { object: 'vi', members: VITEST_MOCKS }]])],
  [
    'bun:test',
    new Map([
      ['vi', { object: 'vi', members: new Set([...VITEST_MOCKS, RESETS]) }],
      ['mock', { object: 'mock', members: new Set(['module']) }],
      ['jest', { object: 'jest', members: new Set(['mock', RESETS]) }],
    ]),
  ],
]);

interface Mocking {
  readonly object: string;
  readonly members: ReadonlySet<string>;
}

function mockingNames(source: SourceFile): {
  direct: Map<string, Mocking>;
  namespaces: Set<string>;
} {
  const direct = new Map<string, Mocking>();
  const namespaces = new Set<string>();
  for (const statement of source.statements) {
    if (!isImportDeclaration(statement)) continue;
    if (!isStringLiteral(statement.moduleSpecifier)) continue;
    const wanted = MOCKING.get(statement.moduleSpecifier.text);
    const bindings = statement.importClause?.namedBindings;
    if (wanted === undefined || bindings === undefined) continue;
    if (isNamespaceImport(bindings)) {
      if (statement.moduleSpecifier.text === 'bun:test') namespaces.add(bindings.name.text);
      continue;
    }
    for (const element of bindings.elements) {
      const found = wanted.get((element.propertyName ?? element.name).text);
      if (found !== undefined) direct.set(element.name.text, found);
    }
  }
  return { direct, namespaces };
}

export interface MockCalls {
  readonly viMock: boolean;
  readonly moduleMock: boolean;
}

export function mockCalls(path: string, text: string): MockCalls {
  const source = parseSourceFile(path, text);
  const { direct, namespaces } = mockingNames(source);
  let viMock = false;
  let moduleMock = false;
  const note = (found: Mocking, member: string): void => {
    if (!found.members.has(member)) return;
    if (found.object === 'vi' && VITEST_MOCKS.has(member)) viMock = true;
    else moduleMock = true;
  };
  const visit = (node: Node): void => {
    if (isCallExpression(node) && isPropertyAccessExpression(node.expression)) {
      const callee = node.expression;
      const target = callee.expression;
      if (isIdentifier(target)) {
        const found = direct.get(target.text);
        if (found !== undefined) note(found, callee.name.text);
      } else if (
        isPropertyAccessExpression(target) &&
        isIdentifier(target.expression) &&
        namespaces.has(target.expression.text)
      ) {
        const found = MOCKING.get('bun:test')?.get(target.name.text);
        if (found !== undefined) note(found, callee.name.text);
      }
    }
    node.forEachChild(visit);
  };
  visit(source);
  return { viMock, moduleMock };
}

const files = testFiles(ROOT);

const read = (path: string): MockCalls => mockCalls(path, readFileSync(join(ROOT, path), 'utf8'));

describe('a test file that mocks a module runs in an isolated group (scripts/test-groups.ts, MOCKS)', () => {
  const calling = files.filter((path) => read(path).moduleMock);

  it('refuses vi.mock and vi.doMock in every test file', () => {
    const refused = files.filter((path) => read(path).viMock);
    expect(
      refused,
      `${refused.join(', ')} call vi.mock or vi.doMock. Under bun test 1.5 they do not reach a module that another module imports (a transitive importer), and nothing hoists them above the imports of the file, so the real module runs and the test passes without its mock. Use mock.module of bun:test, and list the file in MOCKS of scripts/test-groups.ts.`,
    ).toEqual([]);
  });

  it('lists every file that calls mock.module, jest.mock or resetModules in MOCKS, or in NODE', () => {
    const missing = calling.filter((path) => !MOCKS.includes(path) && !NODE.includes(path));
    expect(
      missing,
      `${missing.join(', ')} call mock.module, jest.mock or resetModules outside an isolated group: a mock takes effect only for a module that the worker loads after it, resetModules leaves a later file of the worker with a second copy of the modules it reloads, and the shared group reuses modules (CLAUDE.md, A test leaves the worker as it found it). List each file in MOCKS of scripts/test-groups.ts, or in NODE when its point is the native transport (each file of NODE runs in a node process of its own).`,
    ).toEqual([]);
  });

  it('lists in MOCKS only files that exist and call mock.module, jest.mock or resetModules', () => {
    const stale = MOCKS.filter((path) => !calling.includes(path));
    expect(
      stale,
      `${stale.join(', ')} are in MOCKS of scripts/test-groups.ts and do not exist or call none of mock.module, jest.mock and resetModules (CLAUDE.md, A test leaves the worker as it found it). Remove each entry.`,
    ).toEqual([]);
  });

  it('puts each test file in one group', () => {
    const lists = [MOCKS, FP64, NO_INLINING, NODE];
    const all = lists.flat();
    expect(
      all.filter((path, index) => all.indexOf(path) !== index),
      'Each file is in more than one of MOCKS, FP64, NO_INLINING and NODE of scripts/test-groups.ts, ' +
        'so it would run in two groups. Keep each file in one list and remove it from the others.',
    ).toEqual([]);
    expect(
      all.filter((path) => !files.includes(path)),
      'Each file is in MOCKS, FP64, NO_INLINING or NODE of scripts/test-groups.ts and is not a test ' +
        'file of src, scripts, examples or packages. Fix the path, or remove the entry.',
    ).toEqual([]);
    expect(
      NO_INLINING_MOCKS.filter((path) => !MOCKS.includes(path)),
      'Each file is in NO_INLINING_MOCKS of scripts/test-groups.ts and not in MOCKS. Add the file to ' +
        'MOCKS, or remove it from NO_INLINING_MOCKS.',
    ).toEqual([]);
  });

  it('does not fire on a fixture string, a hoisted value or an unrelated mock', () => {
    const fixture = 'const text = "mock.module(\'x\');";\n';
    const hoisted = "import { vi } from 'vitest';\nconst a = vi.hoisted(() => 1);\n";
    const other = "const mock = { module() {} };\nmock.module('x');\n";
    const none = { viMock: false, moduleMock: false };
    expect(mockCalls('a.test.ts', fixture)).toEqual(none);
    expect(mockCalls('a.test.ts', hoisted)).toEqual(none);
    expect(mockCalls('a.test.ts', other)).toEqual(none);
  });

  it('fires on mock.module, jest.mock, a namespace import of bun:test and a renamed binding', () => {
    const module = { viMock: false, moduleMock: true };
    expect(
      mockCalls('a.test.ts', "import { mock } from 'bun:test';\nmock.module('x', () => ({}));\n"),
    ).toEqual(module);
    expect(
      mockCalls('a.test.ts', "import { jest } from 'bun:test';\njest.mock('x', () => ({}));\n"),
    ).toEqual(module);
    expect(
      mockCalls('a.test.ts', "import * as bt from 'bun:test';\nbt.mock.module('x', () => ({}));\n"),
    ).toEqual(module);
    expect(
      mockCalls('a.test.ts', "import * as bt from 'bun:test';\nbt.jest.mock('x', () => ({}));\n"),
    ).toEqual(module);
    expect(
      mockCalls('a.test.ts', "import { mock as m } from 'bun:test';\nm.module('x', () => ({}));\n"),
    ).toEqual(module);
  });

  it('fires on vi.resetModules and jest.resetModules as a call that needs an isolated group', () => {
    const module = { viMock: false, moduleMock: true };
    expect(mockCalls('a.test.ts', "import { vi } from 'bun:test';\nvi.resetModules();\n")).toEqual(
      module,
    );
    expect(
      mockCalls('a.test.ts', "import * as bt from 'bun:test';\nbt.jest.resetModules();\n"),
    ).toEqual(module);
    expect(mockCalls('a.test.ts', "import { vi } from 'vitest';\nvi.resetModules();\n")).toEqual({
      viMock: false,
      moduleMock: false,
    });
  });

  it('fires on vi.mock and vi.doMock as the call that it refuses', () => {
    const vi = { viMock: true, moduleMock: false };
    expect(mockCalls('a.test.ts', "import { vi } from 'vitest';\nvi.mock('x');\n")).toEqual(vi);
    expect(mockCalls('a.test.ts', "import { vi } from 'vitest';\nawait vi.doMock('x');\n")).toEqual(
      vi,
    );
    expect(mockCalls('a.test.ts', "import { vi as v } from 'bun:test';\nv.mock('x');\n")).toEqual(
      vi,
    );
  });
});

describe('a test file takes its API from bun:test', () => {
  it('imports nothing from vitest', () => {
    const importing = files.filter((path) => {
      const source = parseSourceFile(path, readFileSync(join(ROOT, path), 'utf8'));
      return source.statements.some(
        (statement) =>
          isImportDeclaration(statement) &&
          isStringLiteral(statement.moduleSpecifier) &&
          statement.moduleSpecifier.text === 'vitest',
      );
    });
    expect(
      importing,
      `${importing.join(', ')} import from 'vitest'. Bun provides that module, but the type check (tsc -p tsconfig.tests.json) does not know it: import from 'bun:test'.`,
    ).toEqual([]);
  });
});
