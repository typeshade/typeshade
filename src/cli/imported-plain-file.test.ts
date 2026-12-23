import { describe, expect, it } from 'bun:test';
import { bothRefuse } from '../testing/both-halves.js';
import { runCli, type CliHost } from './run.js';

const APP = `"use typeshade";
import { GAIN } from './layout';
export function brighten(x: f32): f32 {
  return x * GAIN;
}
`;

function run(argv: string[], layout: string) {
  const files: Record<string, string> = { '/p/app.shade.ts': APP, '/p/layout.ts': layout };
  const out: string[] = [];
  const host: CliHost = {
    cwd: '/p',
    readFile: (path) => files[path],
    writeFile: (path, text) => void (files[path] = text),
    kind: (path) => (files[path] !== undefined ? 'file' : path === '/p' ? 'directory' : undefined),
    isSymbolicLink: () => false,
    realPath: (path) => path,
    list: () => Object.keys(files).map((f) => f.slice('/p/'.length)),
    stdout: (text) => void out.push(text),
    stderr: (text) => void out.push(text),
  };
  const status = runCli(argv, host, { version: '0' });
  return { status, output: out.join(''), files };
}

describe('typeshade over a shader that imports a plain file (change 0208)', () => {
  it('checks it, and writes its host view', () => {
    const plain = 'export const GAIN = 2;';
    expect(run(['check'], plain)).toMatchObject({ status: 0 });
    const synced = run(['sync'], plain);
    expect(synced.status).toBe(0);
    expect(synced.files['/p/app.shade.typeshade.ts']).toContain('brighten');
  });

  it('reports the sentence of the compiler and the editor, once', () => {
    const plain = 'export const GAIN = readGain();';
    const sentence = '"GAIN" of "./layout.ts" has no value at compile time: it calls "readGain()".';
    bothRefuse(APP, 'TS8072', sentence, { compile: { readDocument: () => plain } });
    const checked = run(['check', '--format', 'short'], plain);
    expect(checked.status).toBe(1);
    expect(checked.output.split(sentence)).toHaveLength(2);
    expect(run(['sync'], plain).status).toBe(1);
  });
});
