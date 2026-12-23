// Verifies: Rule 6.12

import { describe, expect, it } from 'bun:test';
import { runCli, type CliHost } from './run.js';

const HOSTED = `"use typeshade";
declare function h(x: f32): f32;
export function f(x: f32): f32 {
  return x;
}
export function g(x: f32): f32 {
  return h(x);
}
`;

const sync = (argv: string[], files: Record<string, string>) => {
  let err = '';
  let out = '';
  const host: CliHost = {
    cwd: '/p',
    readFile: (path) => files[path],
    writeFile: (path, text) => void (files[path] = text),
    isSymbolicLink: () => false,
    realPath: (path) => path,
    kind: (path) => (files[path] !== undefined ? 'file' : undefined),
    list: () => [],
    stdout: (text) => void (out += text),
    stderr: (text) => void (err += text),
  };
  return { status: runCli(argv, host, { version: '9.9.9' }), err, out };
};

describe('typeshade sync on a module with a host function', () => {
  it('writes the view, names the symbol with its line and exits 0, with and without --check', () => {
    const files: Record<string, string> = { '/p/a.shade.ts': HOSTED };
    const written = sync(['sync', 'a.shade.ts'], files);
    expect(files['/p/a.shade.typeshade.ts']).toContain('export declare');
    const checked = sync(['sync', '--check', 'a.shade.ts'], files);
    for (const run of [written, checked]) {
      expect(run.status).toBe(0);
      expect(run.err).toBe('');
      expect(run.out).toContain(
        `a.shade.ts:2:1 note: The host's shader text supplies the function "h", so typeshade/runtime does not load this module.`,
      );
    }
  });
});
