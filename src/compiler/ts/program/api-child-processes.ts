import { execFileSync } from 'node:child_process';

export function apiChildProcesses(): number[] {
  const listing = execFileSync('ps', ['-o', 'pid=,args=', '--ppid', String(process.pid)], {
    encoding: 'utf8',
  });
  return listing
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.includes(' --api'))
    .map((line) => Number(line.split(/\s+/, 1)[0]));
}

export function killApiChildProcesses(): void {
  for (const pid of apiChildProcesses()) process.kill(pid, 'SIGKILL');
  waitUntil(() => apiChildProcesses().length === 0);
}

function waitUntil(done: () => boolean): void {
  const deadline = Date.now() + 5000;
  while (!done()) {
    if (Date.now() > deadline) throw new Error('The API child process outlived its kill.');
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
  }
}
