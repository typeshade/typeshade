import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';

const FIXTURE = fileURLToPath(new URL('./process-exit.fixture.ts', import.meta.url));
const REPOSITORY_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const EXIT_LIMIT_MS = 10_000;
const NODE_HOST = 'node';

function runFixture(mode: 'exit' | 'hold'): { host: ChildProcess; apiChild: Promise<number> } {
  const host = spawn(
    NODE_HOST,
    [
      '--experimental-transform-types',
      '--disable-warning=ExperimentalWarning',
      '--import',
      './scripts/node/register.mjs',
      FIXTURE,
      mode,
    ],
    { cwd: REPOSITORY_ROOT, stdio: ['ignore', 'pipe', 'inherit'] },
  );
  const apiChild = new Promise<number>((resolve, reject) => {
    let output = '';
    host.stdout?.on('data', (chunk: Buffer) => {
      output += chunk.toString();
      const printed = /compiled (\d+)/.exec(output);
      if (printed?.[1] !== undefined) resolve(Number(printed[1]));
    });
    host.on('close', () => reject(new Error(`The fixture ended before it compiled: ${output}`)));
  });
  return { host, apiChild };
}

function exitOf(host: ChildProcess): Promise<number | null> {
  return new Promise((resolve) => host.on('close', (code) => resolve(code)));
}

function isGoneOrZombie(pid: number): boolean {
  try {
    process.kill(pid, 0);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ESRCH') return true;
    throw error;
  }
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
    return stat.slice(stat.lastIndexOf(')') + 2).startsWith('Z');
  } catch {
    return true;
  }
}

async function untilGone(pid: number): Promise<void> {
  const deadline = Date.now() + 5000;
  while (!isGoneOrZombie(pid)) {
    if (Date.now() > deadline) throw new Error(`Process ${pid} outlived its host.`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

describe('a host that compiles once', () => {
  it('exits with code 0 and leaves no API child process', async () => {
    const { host, apiChild } = runFixture('exit');
    const limit = setTimeout(() => host.kill('SIGKILL'), EXIT_LIMIT_MS);
    const child = await apiChild;
    expect(await exitOf(host)).toBe(0);
    clearTimeout(limit);
    await untilGone(child);
  }, 20_000);

  it('leaves no API child process when it is killed with SIGKILL', async () => {
    const { host, apiChild } = runFixture('hold');
    const child = await apiChild;
    expect(isGoneOrZombie(child)).toBe(false);
    const ended = exitOf(host);
    host.kill('SIGKILL');
    await ended;
    await untilGone(child);
  }, 20_000);
});
