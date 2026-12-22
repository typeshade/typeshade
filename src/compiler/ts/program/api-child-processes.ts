import { execFileSync } from 'node:child_process';
import { withSharedApi } from './session.js';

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

// Why: 7.1's sync API exposes no pid, and its channel keeps the child process in private fields.
function sharedApiChildPid(): number {
  const pid: unknown = withSharedApi((api) => {
    const channel = Reflect.get(Reflect.get(api, 'client'), 'channel');
    return Reflect.get(Reflect.get(channel, 'child'), 'pid');
  });
  if (typeof pid !== 'number') throw new Error('The shared API holds no child process pid.');
  return pid;
}

export function killApiChildProcesses(): void {
  const pid = sharedApiChildPid();
  process.kill(pid, 'SIGKILL');
  waitUntil(() => !apiChildProcesses().includes(pid));
}

function waitUntil(done: () => boolean): void {
  const deadline = Date.now() + 5000;
  while (!done()) {
    if (Date.now() > deadline) throw new Error('The API child process outlived its kill.');
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
  }
}
