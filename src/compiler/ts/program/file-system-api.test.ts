import { serverFS } from 'typescript/fs';
import type { FileSystemCallbacks } from 'typescript/fs';
import { afterEach, describe, expect, it, spyOn } from 'bun:test';
import { WasmTransport } from 'typescript/wasm';
import { withSourceUnit } from './compile-unit.js';
import { compilerHost } from './compiler-host.js';
import { withFileSystemApi } from './file-system-api.js';
import { resetCompilerTransport } from './init-compiler.js';
import { withSharedApi } from './session.js';
import { runningReactor, stoppedReactorModule } from './wasm-reactor.js';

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

afterEach(() => {
  resetCompilerTransport();
});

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

  it('starts no shared reactor and keeps no module when none ran before it', () => {
    resetCompilerTransport();
    withFileSystemApi('/app', FROM_MEMORY, () => undefined);
    expect(runningReactor()).toBeUndefined();
    expect(stoppedReactorModule()).toBeUndefined();
  });

  it('closes the transport of its own reactor after a return and after a throw', () => {
    const closed = new Set<WasmTransport>();
    const original = WasmTransport.prototype.close;
    const close = spyOn(WasmTransport.prototype, 'close').mockImplementation(function (
      this: WasmTransport,
    ) {
      closed.add(this);
      original.call(this);
    });
    try {
      withFileSystemApi('/app', FROM_MEMORY, () => undefined);
      expect(() =>
        withFileSystemApi('/app', FROM_MEMORY, () => {
          throw new Error('the reader failed');
        }),
      ).toThrow('the reader failed');
      const own = compilerHost().nativeTransportResolves() ? 0 : 2;
      expect(closed.size).toBe(own);
      for (const transport of closed) expect(Reflect.get(transport, 'closed')).toBe(true);
    } finally {
      close.mockRestore();
    }
  });
});
