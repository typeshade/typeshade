import type { RunRequest, RunResult } from './system.js';

const LIMIT_PASSED = 124;
const NOT_STARTED = 127;
const OUTER_MARGIN_MS = 30_000;
const MOST_OUTPUT = 512 * 1024 * 1024;

export const RUN_SCRIPT = String.raw`
const { spawn, spawnSync } = require('node:child_process');
const { file, args, limitMs } = JSON.parse(process.env.TYPESHADE_RUN);
delete process.env.TYPESHADE_RUN;
const windows = process.platform === 'win32';
const start = () => {
  try {
    return spawn(file, args, { stdio: ['ignore', 'pipe', 'ignore'], detached: !windows, windowsHide: true });
  } catch {
    process.exit(${String(NOT_STARTED)});
  }
};
const child = start();
const chunks = [];
let passed = false;
let done = false;
const finish = (code) => {
  if (done) return;
  done = true;
  clearTimeout(timer);
  process.stdout.write(Buffer.concat(chunks), () => process.exit(code));
};
const codeOf = (status) => (passed ? ${String(LIMIT_PASSED)} : status === 0 ? 0 : 1);
const timer = setTimeout(() => {
  passed = true;
  if (windows) {
    const taskkill = process.env.SystemRoot + '\\System32\\taskkill.exe';
    spawnSync(taskkill, ['/T', '/F', '/PID', String(child.pid)], { stdio: 'ignore' });
  } else {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      child.kill('SIGKILL');
    }
  }
  setTimeout(() => finish(${String(LIMIT_PASSED)}), 2000);
}, limitMs);
child.stdout.on('data', (chunk) => chunks.push(chunk));
child.on('error', () => finish(${String(NOT_STARTED)}));
child.on('exit', (status) => setTimeout(() => finish(codeOf(status)), 2000));
child.on('close', (status) => finish(codeOf(status)));
`;

const REMOVE_SCRIPT = String.raw`
require('node:fs').rm(
  process.env.TYPESHADE_FOLDER,
  { recursive: true, force: true, maxRetries: 20, retryDelay: 250 },
  (error) => {
    process.exitCode = error ? 1 : 0;
  },
);
`;

const REMOVE_LIMIT_MS = 60_000;

export type SpawnSync = (
  file: string,
  args: readonly string[],
  options: {
    readonly env: Readonly<Record<string, string | undefined>>;
    readonly encoding: 'utf8';
    readonly timeout: number;
    readonly maxBuffer: number;
    readonly windowsHide: boolean;
  },
) => {
  readonly status: number | null;
  readonly stdout: string | null;
  readonly error?: unknown;
};

export function runLimited(
  spawnSync: SpawnSync,
  node: string,
  env: Readonly<Record<string, string | undefined>>,
  { file, args, env: added, limitMs }: RunRequest,
): RunResult {
  const ran = spawnSync(node, ['-e', RUN_SCRIPT], {
    env: {
      ...env,
      ...added,
      TYPESHADE_RUN: JSON.stringify({ file, args, limitMs }),
    },
    encoding: 'utf8',
    timeout: limitMs + OUTER_MARGIN_MS,
    maxBuffer: MOST_OUTPUT,
    windowsHide: true,
  });
  const stdout = ran.stdout ?? '';
  if (ran.status === 0) return { outcome: 'ok', stdout };
  if (ran.status === LIMIT_PASSED) return { outcome: 'limit', stdout };
  if (ran.status === NOT_STARTED) return { outcome: 'not-started', stdout };
  const timedOut = (ran.error as { readonly code?: string } | undefined)?.code === 'ETIMEDOUT';
  return { outcome: timedOut ? 'limit' : 'failed', stdout };
}

export function removeInChild(
  spawnSync: SpawnSync,
  node: string,
  env: Readonly<Record<string, string | undefined>>,
  folder: string,
): void {
  runLimited(spawnSync, node, env, {
    file: node,
    args: ['-e', REMOVE_SCRIPT],
    env: { TYPESHADE_FOLDER: folder },
    limitMs: REMOVE_LIMIT_MS,
  });
}
