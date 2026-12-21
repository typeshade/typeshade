import { spawnSync } from 'node:child_process';
import { dirname } from 'node:path';

export function formatText(text: string, filepath: string): string {
  const result = spawnSync('bun', ['fmt', '--no-script', '--stdin-filepath', filepath], {
    cwd: dirname(filepath),
    input: text,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  if (result.status !== 0) {
    throw new Error(`bun fmt refused ${filepath}: ${result.stderr || result.error?.message}`);
  }
  return result.stdout;
}
