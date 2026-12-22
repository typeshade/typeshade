import { describe, expect, it } from 'bun:test';
import { compile } from '../compile.js';
import { apiChildProcesses } from './api-child-processes.js';
import { withSharedApi } from './session.js';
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

  it('holds no source file, no snapshot and one child process after many compile() calls', () => {
    const held = (): readonly number[] =>
      withSharedApi((api) => [heldSourceFiles(api), heldSnapshots(api)]);
    const before = held();
    for (let i = 0; i < 20; i++) expect(compile(SHADER).wgsl).toBeDefined();
    expect(held()).toEqual(before);
    expect(apiChildProcesses()).toHaveLength(1);
  });
});
