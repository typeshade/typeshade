import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ModuleKind, ModuleResolutionKind } from 'typescript/sync';
import type { Project, RawCompilerOptions } from 'typescript/sync';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { apiChildProcesses, killApiChildProcesses } from './api-child-processes.js';
import { openProject, openResolver, withOpenProject } from './open-project.js';
import { withSharedApi } from './session.js';

const OPTIONS: RawCompilerOptions = {
  module: ModuleKind.ESNext,
  moduleResolution: ModuleResolutionKind.Bundler,
  allowImportingTsExtensions: true,
  noEmit: true,
  noLib: true,
  types: [],
};

const ABANDONED = 'The API that held this object was abandoned; open it again.';

const root = mkdtempSync(join(tmpdir(), 'typeshade-open-project-native-'));
const helper = join(root, 'helper.ts');
const main = join(root, 'main.ts');

beforeAll(() => {
  writeFileSync(helper, 'export const helper = 1;\n');
  mkdirSync(join(root, 'node_modules', 'pkg'), { recursive: true });
  writeFileSync(join(root, 'node_modules', 'pkg', 'index.d.ts'), 'export declare const pkg: 2;\n');
  writeFileSync(
    join(root, 'node_modules', 'pkg', 'package.json'),
    '{"name":"pkg","types":"index.d.ts"}',
  );
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const MAIN_TEXT = `import { helper } from './helper.ts';\nimport { pkg } from 'pkg';\nexport const sum = helper + pkg;\n`;

function unresolvedImports(project: Project): string[] {
  return project.program
    .getSemanticDiagnostics(main)
    .filter((diagnostic) => diagnostic.code === 2307)
    .map((diagnostic) => diagnostic.text);
}

describe('withOpenProject', () => {
  const files = [{ fileName: main, text: MAIN_TEXT }];

  it('reports the failure of the callback when the API dies inside it', () => {
    expect(() =>
      withOpenProject({ files, compilerOptions: OPTIONS, disk: 'unread' }, () => {
        killApiChildProcesses();
        throw new Error('the reader failed');
      }),
    ).toThrow('the reader failed');
    expect(
      withOpenProject({ files, compilerOptions: OPTIONS, disk: 'read' }, unresolvedImports),
    ).toEqual([]);
  });
});

describe('openProject', () => {
  const request = {
    files: [{ fileName: main, text: MAIN_TEXT }],
    compilerOptions: OPTIONS,
    disk: 'read',
  } as const;

  it('starts no API process when close() follows an abandon', () => {
    const open = openProject(request);
    killApiChildProcesses();
    expect(() => withSharedApi((api) => api.createSourceFile('/dead.ts', 'let x;'))).toThrow();
    expect(apiChildProcesses()).toHaveLength(0);
    open.close();
    expect(apiChildProcesses()).toHaveLength(0);
  });

  it('refuses a use after its API was abandoned, closes without a throw, and opens again', () => {
    const open = openProject(request);
    killApiChildProcesses();
    expect(() => withSharedApi((api) => api.createSourceFile('/dead.ts', 'let x;'))).toThrow();
    expect(() => open.use(unresolvedImports)).toThrow(ABANDONED);
    expect(() => open.close()).not.toThrow();
    const reopened = openProject(request);
    expect(reopened.use(unresolvedImports)).toEqual([]);
    reopened.close();
    expect(apiChildProcesses()).toHaveLength(1);
  });
});

describe('withResolver and openResolver', () => {
  it('holds a resolver until close() and refuses a use after an abandon', () => {
    const open = openResolver(OPTIONS);
    const found = open.use((resolver) =>
      resolver.resolveModuleName('pkg', root, ModuleKind.ESNext),
    );
    expect(found.resolvedModule).toBeDefined();
    killApiChildProcesses();
    expect(() => withSharedApi((api) => api.createSourceFile('/dead.ts', 'let x;'))).toThrow();
    expect(() => open.use(() => undefined)).toThrow(ABANDONED);
    expect(() => open.close()).not.toThrow();
  });
});
