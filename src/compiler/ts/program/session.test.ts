import { describe, expect, it } from 'vitest';
import { compile } from '../compile.js';
import { apiChildProcesses, killApiChildProcesses } from './api-child-processes.js';
import { withSharedApi } from './session.js';
import { TypeScriptProcessLost } from './transport-failure.js';
import { heldSnapshots, heldSourceFiles } from '../../../testing/typescript-api-handles.js';

const SHADER = `"use typeshade";
export function fs(): vec4 { return vec4(1, 0, 0, 1); }
`;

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

  it('throws TypeScriptProcessLost for a dead child process and starts a new API on the next call', () => {
    const dead = withSharedApi((api) => api);
    killApiChildProcesses();
    expect(() => withSharedApi((api) => api.createSourceFile('/dead.ts', 'let x;'))).toThrow(
      TypeScriptProcessLost,
    );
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
