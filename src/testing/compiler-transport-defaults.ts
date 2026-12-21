import { afterAll } from 'vitest';

afterAll(async () => {
  const { transportLeftChanged } = await import('../compiler/ts/program/init-compiler.js');
  if (typeof transportLeftChanged !== 'function') return;
  const left = transportLeftChanged();
  if (left.length === 0) return;
  throw new Error(
    `This test file left the compiler transport changed: ${left.join('; ')}. A worker without isolation hands that state to the next file (CLAUDE.md, A test leaves the worker as it found it). Call resetCompilerTransport() in an afterEach, and call the function that replaceCompilerHost() returned in a finally.`,
  );
});
