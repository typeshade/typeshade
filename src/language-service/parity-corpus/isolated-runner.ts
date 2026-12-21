import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CaptureStamp } from './capture-source.js';
import type { Captured, SourceRunner } from './capture.js';

const CLI = fileURLToPath(new URL('./capture-cli.ts', import.meta.url));

export function isolatedRunner(root: string, stamp: CaptureStamp): SourceRunner {
  const scratch = mkdtempSync(join(tmpdir(), 'parity-corpus-'));
  let counter = 0;
  return (source, full) =>
    new Promise<Captured>((resolve, reject) => {
      const result = join(scratch, `${counter++}.json`);
      const args = [
        CLI,
        '--root',
        root,
        '--commit',
        stamp.commit,
        '--source',
        source.id,
        '--full',
        full ? '1' : '0',
        '--result',
        result,
      ];
      const child = spawn(process.execPath, args, { stdio: ['ignore', 'inherit', 'inherit'] });
      child.on('error', reject);
      child.on('exit', (code) => {
        if (code !== 0) return reject(new Error(`capture of ${source.id} exited with ${code}`));
        const parsed = JSON.parse(readFileSync(result, 'utf8')) as Captured;
        rmSync(result);
        resolve(parsed);
      });
    });
}
