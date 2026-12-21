import { describe, expect, it } from 'vitest';
import { compile } from '../compile.js';
import { apiChildProcesses, killApiChildProcesses } from './api-child-processes.js';
import { withOpenProject } from './open-project.js';
import { openOnSharedApi, withSharedApi } from './session.js';
import { isTransportFailure, TypeScriptProcessLost } from './transport-failure.js';

const SHADER = `"use typeshade";
export function fs(): vec4 { return vec4(1, 0, 0, 1); }
`;

function errorWith(message: string, code?: string): Error {
  return Object.assign(new Error(message), code === undefined ? {} : { code });
}

describe('isTransportFailure', () => {
  it.each([
    ['a write to a dead child', errorWith('EPIPE: broken pipe, write', 'EPIPE')],
    ['a write to a closed pipe', errorWith('EBADF: bad file descriptor, write', 'EBADF')],
    ['a reset connection', errorWith('read ECONNRESET', 'ECONNRESET')],
    [
      'a child that ends during a request',
      errorWith('Unexpected EOF while reading from child process (code 9)'),
    ],
    ['a closed channel', errorWith('SyncRpcChannel is closed')],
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
    ['an error with another code', errorWith('ENOENT: no such file', 'ENOENT')],
    ['a value that is no error', 'EPIPE'],
  ])('classifies %s as no transport failure', (_name, error) => {
    expect(isTransportFailure(error)).toBe(false);
  });
});

describe('TypeScriptProcessLost', () => {
  it('keeps the failure that it wraps as its cause', () => {
    const cause = errorWith('EPIPE: broken pipe, write', 'EPIPE');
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
        throw errorWith('EPIPE: broken pipe, write', 'EPIPE');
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
