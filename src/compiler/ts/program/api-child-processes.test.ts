import { spawn } from 'node:child_process';
import { describe, expect, it } from 'bun:test';
import { apiChildProcesses, killApiChildProcesses } from './api-child-processes.js';
import { withSharedApi } from './session.js';

function waitFor(done: () => boolean): void {
  const deadline = Date.now() + 5000;
  while (!done() && Date.now() < deadline)
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
}

describe('killApiChildProcesses', () => {
  it('kills the child process of the shared API and no other process that runs --api', () => {
    const decoy = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)', '--', '--api'], {
      stdio: 'ignore',
    });
    try {
      withSharedApi((api) => api);
      waitFor(() => apiChildProcesses().includes(decoy.pid!));
      const before = apiChildProcesses();
      expect<unknown>(before).toContain(decoy.pid);
      expect(before).toHaveLength(2);
      killApiChildProcesses();
      expect<unknown>(apiChildProcesses()).toEqual([decoy.pid]);
      expect(() => withSharedApi((api) => api.createSourceFile('/dead.ts', 'let x;'))).toThrow();
      const live = withSharedApi((api) => api.createSourceFile('/live.ts', 'let x;'));
      expect(live.sourceFile.text).toBe('let x;');
      live.dispose();
    } finally {
      decoy.kill('SIGKILL');
    }
  });
});
