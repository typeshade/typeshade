import { serverFS } from 'typescript/fs';
import type { FileSystemCallbacks } from 'typescript/fs';
import { describe, expect, it } from 'bun:test';
import { withSourceUnit } from './compile-unit.js';
import { withFileSystemApi } from './file-system-api.js';
import { withSharedApi } from './session.js';

const FILES = new Map([
  ['/app/tsconfig.json', '{ "extends": "./base.json", "compilerOptions": { "strict": true } }'],
  ['/app/base.json', '{ "compilerOptions": { "module": "esnext", "noEmit": true } }'],
]);

const FROM_MEMORY: FileSystemCallbacks = {
  directoryExists: (path) => path === '/' || path === '/app',
  fileExists: (path) => FILES.has(path),
  getAccessibleEntries: (path) => ({
    files: path === '/app' ? ['tsconfig.json', 'base.json'] : [],
    directories: path === '/' ? ['app'] : [],
    symlinks: undefined,
  }),
  readFile: (path) => FILES.get(path),
  realpath: serverFS.identity,
  stat: serverFS.fakeStat,
  writeFile: serverFS.error,
  removeFile: serverFS.error,
};

describe('withFileSystemApi', () => {
  it('reads a configuration and its extends from the callbacks, not from the disk', () => {
    const parsed = withFileSystemApi('/app', FROM_MEMORY, (api) =>
      api.parseJsonConfigFileContent(
        api.parseConfigFileTextToJson('/app/tsconfig.json', FILES.get('/app/tsconfig.json')!)
          .config,
        { configFileName: '/app/tsconfig.json' },
      ),
    );
    expect(parsed.options.strict).toBe(true);
    expect(parsed.options.noEmit).toBe(true);
  });

  it('closes its API after the callback returns and when it throws', () => {
    const api = withFileSystemApi('/app', FROM_MEMORY, (open) => open);
    expect(() => api.createSourceFile('/closed.ts', '')).toThrow();
    let inside: typeof api | undefined;
    expect(() =>
      withFileSystemApi('/app', FROM_MEMORY, (open) => {
        inside = open;
        throw new Error('the reader failed');
      }),
    ).toThrow('the reader failed');
    expect(() => inside!.createSourceFile('/closed.ts', '')).toThrow();
  });

  it('leaves the shared API open and answering after it closes its own', () => {
    const before = withSharedApi((api) => api);
    withFileSystemApi('/app', FROM_MEMORY, () => undefined);
    expect(withSharedApi((api) => api)).toBe(before);
    expect(
      withSourceUnit('after.ts', 'export const a = 1;\n', (unit) => unit.syntaxErrors),
    ).toEqual([]);
  });
});
