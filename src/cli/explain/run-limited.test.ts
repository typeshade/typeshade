import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'bun:test';
import type { CliHost } from '../run.js';
import { openDriver, type Driver, type LinkedRow } from './driver.js';
import type { RunRequest, SystemHost } from './system.js';
import { removeInChild, runLimited } from './run-limited.js';

const node = (script: string, limitMs: number): RunRequest => ({
  file: 'node',
  args: ['-e', script],
  limitMs,
});

const limited = (request: RunRequest) => runLimited(spawnSync, 'node', process.env, request);

const PARENT = `
const { spawn } = require('node:child_process');
const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'inherit' });
require('node:fs').writeFileSync(process.env.PIDS, JSON.stringify([process.pid, child.pid]));
setInterval(() => {}, 1000);
`;

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  try {
    return !/^\d+ \(.*\) Z/.test(readFileSync(`/proc/${String(pid)}/stat`, 'utf8'));
  } catch {
    return true;
  }
};

const end = (started: readonly number[]): void => {
  for (const pid of started.filter(alive)) process.kill(pid, 'SIGKILL');
};

describe('a program that the command starts', () => {
  it('gives its output, its failure and a file that does not start', () => {
    expect(limited(node('process.stdout.write("x".repeat(3e6))', 60_000))).toEqual({
      outcome: 'ok',
      stdout: 'x'.repeat(3e6),
    });
    expect(limited(node('process.exit(3)', 60_000)).outcome).toBe('failed');
    expect(limited({ file: '/no/such/program', args: [], limitMs: 60_000 }).outcome).toBe(
      'not-started',
    );
  });

  it('does not start a program whose name no system can hold', () => {
    expect(limited({ file: 'no\0program', args: [], limitMs: 60_000 }).outcome).toBe('not-started');
  });

  it('is ended with its child at the limit, and the temporary folder is gone', () => {
    const scratch = mkdtempSync(join(tmpdir(), 'typeshade watch 한글 '));
    const pids = join(scratch, 'pids.json');
    const works: string[] = [];
    const system: SystemHost = {
      platform: 'win32',
      env: { ProgramFiles: scratch },
      newTemporaryFolder() {
        works.push(mkdtempSync(join(scratch, 'work-')));
        return works.at(-1)!;
      },
      makeFolder: (path) => void mkdirSync(path),
      removeFolder: (path) => removeInChild(spawnSync, 'node', process.env, path),
      fileUrl: (path) => pathToFileURL(path).href,
      run: (request) =>
        request.args.includes('--headless')
          ? limited({ ...node(PARENT, 8000), env: { PIDS: pids } })
          : { outcome: 'failed', stdout: '' },
    };
    const host = {
      writeFile: (path: string, text: string) => writeFileSync(path, text),
      kind: (path: string) => (path.endsWith('msedge.exe') ? 'file' : undefined),
      list: (path: string) => (existsSync(path) ? readdirSync(path) : []),
      stderr: () => {},
    } as unknown as CliHost;
    try {
      const driver = openDriver(host, system) as Driver;
      const row: LinkedRow = {
        entry: 'fs',
        shown: '"fs"',
        stage: 'fragment',
        program: { vertex: '', fragment: '' },
        link: { linkedWith: 'a vertex shader' },
        fullScreenReads: [],
      };
      expect(driver.measure([row]).get(row)).toEqual({
        notReported: 'the link passed the limit of 5 minutes, and Edge was stopped',
        linkedWith: 'a vertex shader',
      });
      const started = JSON.parse(readFileSync(pids, 'utf8')) as number[];
      expect(started.map(alive)).toEqual([false, false]);
      expect(works.map((w) => existsSync(w))).toEqual([false]);
    } finally {
      if (existsSync(pids)) end(JSON.parse(readFileSync(pids, 'utf8')) as number[]);
      rmSync(scratch, { recursive: true, force: true });
    }
  }, 60_000);
});
