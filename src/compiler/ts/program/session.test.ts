import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { compile } from '../compile.js';
import { withSharedApi } from './session.js';
import { heldSnapshots, heldSourceFiles } from '../../../testing/typescript-api-handles.js';

const SHADER = `"use typeshade";
export function fs(): vec4 { return vec4(1, 0, 0, 1); }
`;

function apiChildProcesses(): number[] {
  const listing = execFileSync('ps', ['-o', 'pid=,args=', '--ppid', String(process.pid)], {
    encoding: 'utf8',
  });
  return listing
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.includes(' --api'))
    .map((line) => Number(line.split(/\s+/, 1)[0]));
}

function killApiChildProcesses(): void {
  for (const pid of apiChildProcesses()) process.kill(pid, 'SIGKILL');
  waitUntil(() => apiChildProcesses().length === 0);
}

function waitUntil(done: () => boolean): void {
  const deadline = Date.now() + 5000;
  while (!done()) {
    if (Date.now() > deadline) throw new Error('The API child process outlived its kill.');
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
  }
}

describe('withSharedApi', () => {
  it('hands every call the same API while its child process answers', () => {
    const first = withSharedApi((api) => api);
    const second = withSharedApi((api) => api);
    expect(second).toBe(first);
    expect(apiChildProcesses()).toHaveLength(1);
  });

  it('keeps the API when the callback throws and the child process still answers', () => {
    const before = withSharedApi((api) => api);
    expect(() =>
      withSharedApi(() => {
        throw new Error('the caller failed');
      }),
    ).toThrow('the caller failed');
    expect(withSharedApi((api) => api)).toBe(before);
  });

  it('rethrows the failure of a dead child process and starts a new API on the next call', () => {
    const dead = withSharedApi((api) => api);
    killApiChildProcesses();
    expect(() => withSharedApi((api) => api.createSourceFile('/dead.ts', 'let x;'))).toThrow();
    const next = withSharedApi((api) => api);
    expect(next).not.toBe(dead);
    const live = withSharedApi((api) => api.createSourceFile('/live.ts', 'let x;'));
    expect(live.sourceFile.text).toBe('let x;');
    live.dispose();
    expect(apiChildProcesses()).toHaveLength(1);
  });

  it('holds no source file, no snapshot and one child process after many compile() calls', () => {
    for (let i = 0; i < 20; i++) expect(compile(SHADER).wgsl).toBeDefined();
    withSharedApi((api) => {
      expect(heldSourceFiles(api)).toBe(0);
      expect(heldSnapshots(api)).toBe(0);
    });
    expect(apiChildProcesses()).toHaveLength(1);
  });
});
