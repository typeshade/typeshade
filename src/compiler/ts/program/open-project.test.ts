import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ModuleKind, ModuleResolutionKind } from 'typescript/sync';
import type { Project, RawCompilerOptions } from 'typescript/sync';
import { afterAll, beforeAll, describe, expect, it, vi } from 'bun:test';
import { heldSnapshots } from '../../../testing/typescript-api-handles.js';
import { apiChildProcesses, killApiChildProcesses } from './api-child-processes.js';
import { openProject, openResolver, withOpenProject, withResolver } from './open-project.js';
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

const root = mkdtempSync(join(tmpdir(), 'typeshade-open-project-'));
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

  it('reads no disk file for the unread view, so each import is unresolved', () => {
    const found = withOpenProject(
      { files, compilerOptions: OPTIONS, disk: 'unread' },
      unresolvedImports,
    );
    expect(found).toHaveLength(2);
  });

  it('reads the disk for the read view, under the files it is given', () => {
    const found = withOpenProject(
      { files, compilerOptions: OPTIONS, disk: 'read' },
      unresolvedImports,
    );
    expect(found).toEqual([]);
  });

  it('hides a path of the disk and keeps the rest for the readExcept view', () => {
    const found = withOpenProject(
      { files, compilerOptions: OPTIONS, disk: { readExcept: [helper] } },
      unresolvedImports,
    );
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('helper.ts');
  });

  it('keeps the layer files visible under a hidden path', () => {
    const found = withOpenProject(
      {
        files: [...files, { fileName: helper, text: 'export const helper = 3;\n' }],
        compilerOptions: OPTIONS,
        disk: { readExcept: [root] },
      },
      unresolvedImports,
    );
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('pkg');
  });

  it('roots the program at the files it is given unless it names root files', () => {
    const roots = withOpenProject(
      { files, rootFiles: [helper], compilerOptions: OPTIONS, disk: 'read' },
      ({ program }) => program.getRootFileNames(),
    );
    expect<unknown>(roots).toEqual([helper]);
  });

  it('answers an import with the resolution it is given', () => {
    const virtual = join(root, 'virtual.ts');
    const found = withOpenProject(
      {
        files: [
          { fileName: main, text: `import { v } from 'virtual';\nexport const w = v;\n` },
          { fileName: virtual, text: 'export const v = 1;\n' },
        ],
        compilerOptions: OPTIONS,
        disk: 'unread',
        resolutions: {
          fallback: 'unresolved',
          entries: [{ moduleName: 'virtual', result: { resolvedFileName: virtual } }],
        },
      },
      unresolvedImports,
    );
    expect(found).toEqual([]);
  });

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

  it('disposes its snapshot after the callback returns and when it throws', () => {
    const before = withSharedApi(heldSnapshots);
    withOpenProject({ files, compilerOptions: OPTIONS, disk: 'unread' }, () => undefined);
    expect(withSharedApi(heldSnapshots)).toBe(before);
    expect(() =>
      withOpenProject({ files, compilerOptions: OPTIONS, disk: 'unread' }, () => {
        throw new Error('the reader failed');
      }),
    ).toThrow('the reader failed');
    expect(withSharedApi(heldSnapshots)).toBe(before);
  });
});

describe('openProject', () => {
  const request = {
    files: [{ fileName: main, text: MAIN_TEXT }],
    compilerOptions: OPTIONS,
    disk: 'read',
  } as const;

  it('holds its snapshot until close() and disposes it once', () => {
    const before = withSharedApi(heldSnapshots);
    const open = openProject(request);
    expect(withSharedApi(heldSnapshots)).toBe(before + 1);
    expect(open.use(unresolvedImports)).toEqual([]);
    open.close();
    open.close();
    expect(withSharedApi(heldSnapshots)).toBe(before);
  });

  it('refuses a use after close()', () => {
    const open = openProject(request);
    open.close();
    expect(() => open.use(unresolvedImports)).toThrow('This object is closed.');
  });

  it('starts no API process when close() follows an abandon', () => {
    const open = openProject(request);
    killApiChildProcesses();
    expect(() => withSharedApi((api) => api.createSourceFile('/dead.ts', 'let x;'))).toThrow();
    expect(apiChildProcesses()).toHaveLength(0);
    open.close();
    expect(apiChildProcesses()).toHaveLength(0);
  });

  it('disposes the snapshot when the program it made has no project', () => {
    const dispose = vi.fn();
    const fake = {
      dispose,
      operation: { createdPrograms: [{ id: 'none' }] },
      getProject: () => undefined,
    };
    withSharedApi((api) => {
      Object.defineProperty(api, 'createSnapshot', { value: () => fake, configurable: true });
      try {
        expect(() => openProject(request)).toThrow('The snapshot holds no project');
      } finally {
        Reflect.deleteProperty(api, 'createSnapshot');
      }
    });
    expect(dispose).toHaveBeenCalledOnce();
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
  it('resolves a package of the disk from the directory it is given', () => {
    const resolved = withResolver(OPTIONS, (resolver) =>
      resolver.resolveModuleName('pkg', root, ModuleKind.ESNext),
    );
    expect(resolved.resolvedModule?.resolvedFileName).toBe(
      join(root, 'node_modules/pkg/index.d.ts'),
    );
  });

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
