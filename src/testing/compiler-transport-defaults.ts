import { afterEach, expect } from 'bun:test';

let reported = '';

afterEach(async () => {
  const { transportLeftChanged } = await import('../compiler/ts/program/init-compiler.js');
  if (typeof transportLeftChanged !== 'function') return;
  const left = transportLeftChanged().join('; ');
  const changed = left !== reported;
  reported = left;
  if (left === '' || !changed) return;
  const file = (expect as unknown as { getState(): { testPath?: string } }).getState().testPath;
  throw new Error(
    `${file ?? 'This test file'} left the compiler transport changed: ${left}. A worker without isolation hands that state to the next file (CLAUDE.md, A test leaves the worker as it found it). Call resetCompilerTransport() in an afterEach, and call the function that replaceCompilerHost() returned in a finally.`,
  );
});
