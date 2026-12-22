import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFileSystem } from 'typescript/fs';
import { describe, expect, it } from 'bun:test';
import { compile } from '../compile.js';
import { apiChildProcesses, killApiChildProcesses } from './api-child-processes.js';
import { withConfiguredProject } from './configured-project.js';
import { withInMemoryProject } from './in-memory-program.js';
import { withOpenProject } from './open-project.js';
import { parseSourceFile } from './source-file.js';
import { openOnSharedApi, withSharedApi } from './session.js';
import {
  isCallbackFailure,
  isTransportFailure,
  TypeScriptProcessLost,
} from './transport-failure.js';

const SHADER = `"use typeshade";
export function fs(): vec4 { return vec4(1, 0, 0, 1); }
`;

function errorWith(message: string, code?: string, stack?: string): Error {
  const error = Object.assign(new Error(message), code === undefined ? {} : { code });
  if (stack !== undefined) error.stack = stack;
  return error;
}

const CHANNEL_STACK = 'Error: write\n    at SyncRpcChannel.writeAllBuf (syncChannel.js:531:35)';

describe('isTransportFailure', () => {
  it.each([
    ['a write to a dead child', errorWith('EPIPE: broken pipe, write', 'EPIPE', CHANNEL_STACK)],
    [
      'a write to a closed pipe',
      errorWith('EBADF: bad file descriptor, write', 'EBADF', CHANNEL_STACK),
    ],
    ['a reset connection', errorWith('read ECONNRESET', 'ECONNRESET', CHANNEL_STACK)],
    [
      'a child that ends during a request',
      errorWith('Unexpected EOF while reading from child process (code 9)'),
    ],
    ['a closed channel', errorWith('SyncRpcChannel is closed')],
    ['a closed wasm transport', errorWith('The TypeScript WASM transport is closed')],
    ['a stopped wasm server', errorWith('The TypeScript WASM server stopped')],
    ['a failed wasm transport', errorWith('TypeScript WASM transport failed: bad frame')],
    [
      'a wasm session that was not created',
      errorWith('Failed to create TypeScript WASM session: session already created'),
    ],
    [
      'a wasm session that did not start',
      errorWith('Failed to start TypeScript WASM session: bad callbacks'),
    ],
  ])('classifies %s as a transport failure', (_name, error) => {
    expect(isTransportFailure(error)).toBe(true);
  });

  it.each([
    ['a server refusal', errorWith('api: client error: snapshot 1 not found')],
    [
      'a server panic',
      errorWith('panic: interface conversion: interface {} is string, not float64'),
    ],
    ['a user error', new Error('the caller failed')],
    [
      'a pipe error that the channel did not raise',
      errorWith('EPIPE: broken pipe, write', 'EPIPE'),
    ],
    ['an error with another code', errorWith('ENOENT: no such file', 'ENOENT')],
    ['a value that is no error', 'EPIPE'],
    [
      'a wasm request that the server refused',
      errorWith('TypeScript WASM request "getSourceFile" failed: no such file'),
    ],
    [
      'the poisoned wasm reactor',
      errorWith('The TypeScript WASM reactor is unusable after an unhandled exception'),
    ],
    [
      'a module that is no TypeScript reactor',
      errorWith('Invalid TypeScript WASM reactor: missing memory'),
    ],
  ])('classifies %s as no transport failure', (_name, error) => {
    expect(isTransportFailure(error)).toBe(false);
  });
});

describe('isCallbackFailure', () => {
  it('classifies the failure of a host callback, and no other error', () => {
    expect(isCallbackFailure(errorWith('Error calling callback `x`: boom'))).toBe(true);
    expect(isCallbackFailure(errorWith('no callback named `x` found'))).toBe(true);
    expect(isCallbackFailure(errorWith('the caller failed'))).toBe(false);
  });

  it('classifies a wasm callback that is not registered or that does not answer at once', () => {
    expect(
      isCallbackFailure(
        errorWith('TypeScript WASM request "x" failed: No callback is registered for readFile'),
      ),
    ).toBe(true);
    expect(
      isCallbackFailure(
        errorWith('TypeScript WASM request "x" is waiting for an asynchronous callback'),
      ),
    ).toBe(true);
    expect(isCallbackFailure(errorWith('TypeScript WASM request "x" failed: boom'))).toBe(false);
  });
});

describe('TypeScriptProcessLost', () => {
  it('keeps the failure that it wraps as its cause', () => {
    const cause = errorWith('EPIPE: broken pipe, write', 'EPIPE', CHANNEL_STACK);
    const lost = new TypeScriptProcessLost(cause);
    expect(lost).toBeInstanceOf(Error);
    expect(lost.name).toBe('TypeScriptProcessLost');
    expect(lost.cause).toBe(cause);
  });
});

describe('withSharedApi', () => {
  it('keeps the API when the caller throws, and makes no request after it', () => {
    const before = withSharedApi((api) => api);
    expect(() =>
      withSharedApi(() => {
        throw new Error('the caller failed');
      }),
    ).toThrow('the caller failed');
    expect(withSharedApi((api) => api)).toBe(before);
    expect(apiChildProcesses()).toHaveLength(1);
  });

  it('keeps the API when the server refuses a request', () => {
    const before = withSharedApi((api) => api);
    const disposed = withOpenProject(
      {
        files: [{ fileName: '/w/a.ts', text: 'export const a = 1;' }],
        compilerOptions: { noLib: true },
        disk: 'unread',
      },
      (project) => project.program,
    );
    const refusal = (() => {
      try {
        withSharedApi(() => disposed.getSyntacticDiagnostics(['/w/a.ts']));
      } catch (error) {
        return error;
      }
      return undefined;
    })();
    expect(refusal).toBeInstanceOf(Error);
    expect(refusal).not.toBeInstanceOf(TypeScriptProcessLost);
    expect(withSharedApi((api) => api)).toBe(before);
  });

  it('throws TypeScriptProcessLost for a dead child, and the next call uses a new API', () => {
    const dead = withSharedApi((api) => api);
    killApiChildProcesses();
    const failure = (() => {
      try {
        withSharedApi((api) => api.createSourceFile('/dead.ts', 'let x;'));
      } catch (error) {
        return error;
      }
      return undefined;
    })();
    expect(failure).toBeInstanceOf(TypeScriptProcessLost);
    expect(isTransportFailure((failure as TypeScriptProcessLost).cause)).toBe(true);
    const next = withSharedApi((api) => api);
    expect(next).not.toBe(dead);
    expect(apiChildProcesses()).toHaveLength(1);
  });
});

describe('openOnSharedApi', () => {
  it('opens once on a new API when the child is dead', () => {
    const dead = withSharedApi((api) => api);
    killApiChildProcesses();
    let attempts = 0;
    const opened = openOnSharedApi((api) => {
      attempts++;
      const retained = api.createSourceFile('/open.ts', 'let x;');
      retained.dispose();
      return api;
    });
    expect(attempts).toBe(2);
    expect(opened).not.toBe(dead);
  });

  it('does not retry an error of the caller', () => {
    let attempts = 0;
    expect(() =>
      openOnSharedApi(() => {
        attempts++;
        throw new Error('the caller failed');
      }),
    ).toThrow('the caller failed');
    expect(attempts).toBe(1);
  });

  it('throws TypeScriptProcessLost when the retry fails as well', () => {
    expect(() =>
      openOnSharedApi(() => {
        throw errorWith('EPIPE: broken pipe, write', 'EPIPE', CHANNEL_STACK);
      }),
    ).toThrow(TypeScriptProcessLost);
  });
});

describe('compile() after the child process died', () => {
  it('returns the normal result in one call', () => {
    compile(SHADER);
    killApiChildProcesses();
    const result = compile(SHADER);
    expect(result.wgsl).toBeDefined();
    expect(apiChildProcesses()).toHaveLength(1);
  });
});

describe('withOpenProject when the child process dies inside it', () => {
  const request = {
    files: [{ fileName: '/w/a.ts', text: 'export const a = 1;' }],
    compilerOptions: { noLib: true },
    disk: 'unread',
  } as const;

  it('runs the callback once, throws TypeScriptProcessLost and opens the next project', () => {
    let runs = 0;
    expect(() =>
      withOpenProject(request, (project) => {
        runs++;
        killApiChildProcesses();
        return project.program.getSyntacticDiagnostics(['/w/a.ts']);
      }),
    ).toThrow(TypeScriptProcessLost);
    expect(runs).toBe(1);
    const next = withOpenProject(request, (project) =>
      project.program.getSyntacticDiagnostics(['/w/a.ts']),
    );
    expect(next).toEqual([]);
    expect(apiChildProcesses()).toHaveLength(1);
  });
});

describe('a loss inside a request that holds the API', () => {
  const request = {
    files: [{ fileName: '/w/a.ts', text: 'export const a = 1;' }],
    compilerOptions: { noLib: true },
    disk: 'unread',
  } as const;

  it('throws TypeScriptProcessLost when a nested opening request already replaced the API', () => {
    expect(() =>
      withOpenProject(request, (project) => {
        killApiChildProcesses();
        expect(parseSourceFile('/w/b.ts', 'let b;').text).toBe('let b;');
        return project.program.getSyntacticDiagnostics(['/w/a.ts']);
      }),
    ).toThrow(TypeScriptProcessLost);
    expect(apiChildProcesses()).toHaveLength(1);
  });
});

describe('a host callback that throws', () => {
  it('abandons the API, rethrows the failure and lets the next call work', () => {
    const poisoned = withSharedApi((api) => api);
    const failure = (() => {
      try {
        withSharedApi((api) => {
          const resolver = api.createModuleResolver(
            { noLib: true },
            {
              resolveModuleName: () => {
                throw new Error('the resolver failed');
              },
            },
          );
          api.createSnapshot({
            fileSystem: createFileSystem([['/w/a.ts', "import './x';"]]),
            createPrograms: [
              {
                rootFiles: ['/w/a.ts'],
                compilerOptions: { noLib: true },
                options: { moduleResolver: resolver },
              },
            ],
          });
        });
      } catch (error) {
        return error;
      }
      return undefined;
    })();
    expect(isCallbackFailure(failure)).toBe(true);
    expect(failure).not.toBeInstanceOf(TypeScriptProcessLost);
    const next = withSharedApi((api) => api);
    expect(next).not.toBe(poisoned);
    expect(parseSourceFile('/w/c.ts', 'let c;').text).toBe('let c;');
    expect(apiChildProcesses()).toHaveLength(1);
  });
});

describe('an opening request after the child process died', () => {
  it('opens an in-memory project in one call', () => {
    withSharedApi((api) => api);
    killApiChildProcesses();
    const text = withInMemoryProject(
      [{ fileName: '/w/a.ts', text: 'export const a = 1;' }],
      { noLib: true },
      (project) => project.program.getSourceFile('/w/a.ts')?.text,
    );
    expect(text).toBe('export const a = 1;');
  });

  it('parses a configuration file in one call', () => {
    const directory = mkdtempSync(join(tmpdir(), 'typeshade-transport-failure-'));
    try {
      writeFileSync(
        join(directory, 'tsconfig.json'),
        '{"compilerOptions":{"noLib":true},"files":["a.ts"]}',
      );
      writeFileSync(join(directory, 'a.ts'), 'export const a = 1;');
      withSharedApi((api) => api);
      killApiChildProcesses();
      const found = withConfiguredProject(
        join(directory, 'tsconfig.json'),
        (project) => project.program.getSourceFile(join(directory, 'a.ts'))?.text,
        { rootFiles: [join(directory, 'a.ts')] },
      );
      expect(found).toBe('export const a = 1;');
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('runs a host callback once for each file, and opens only once more', () => {
    const files = ['/w/a.ts', '/w/b.ts'];
    const asked: string[] = [];
    withSharedApi((api) => api);
    killApiChildProcesses();
    let opens = 0;
    withOpenProject(
      {
        files: files.map((fileName) => ({ fileName, text: '' })),
        compilerOptions: { noLib: true },
        disk: 'unread',
      },
      () => {
        opens++;
        for (const file of files) asked.push(file);
      },
    );
    expect(opens).toBe(1);
    expect(asked).toEqual(files);
  });
});
