import { runCli, type CliHost } from '../cli/run.js';

export type Files = Readonly<Record<string, string>>;

export interface Ran {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
}

export function runCommand(argv: readonly string[], files: Files, version = '9.9.9'): Ran {
  const out: string[] = [];
  const err: string[] = [];
  const host: CliHost = {
    cwd: '/p',
    readFile: (path) => files[path],
    writeFile: () => {
      throw new Error('typeshade results writes no file');
    },
    isSymbolicLink: () => false,
    realPath: (path) => path,
    kind: (path) => (files[path] === undefined ? undefined : 'file'),
    list: () => [],
    stdout: (text) => void out.push(text),
    stderr: (text) => void err.push(text),
  };
  const status = runCli(argv, host, { version });
  return { status, stdout: out.join(''), stderr: err.join('') };
}

export const shader = (body: string): string => `"use typeshade";\n${body}`;

export const savedResults = (
  source: string,
  extra: readonly string[] = [],
  files: Files = {},
): string =>
  runCommand(['results', '--format', 'json', ...extra, 'a.shade.ts'], {
    ...files,
    '/p/a.shade.ts': source,
  }).stdout;

export function compared(
  before: string,
  after: string,
  extra: readonly string[] = [],
  files: Files = {},
): Ran {
  return runCommand(['results', '--against', 'before.json', 'a.shade.ts'], {
    ...files,
    '/p/a.shade.ts': after,
    '/p/before.json': savedResults(before, extra, files),
  });
}
