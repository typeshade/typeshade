import { spawnSync } from 'node:child_process';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function runFormatter(root: string, args: readonly string[], input?: string) {
  const result = spawnSync('bun', ['fmt', '--no-script', ...args], {
    cwd: root,
    input,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  if (result.status !== 0) {
    throw new Error(`bun fmt refused ${args.join(' ')}: ${result.stderr || result.error?.message}`);
  }
  return result.stdout;
}

const under = (root: string, path: string): string =>
  isAbsolute(path) ? relative(root, path) : path;

export function formatAs(path: string, text: string, root: string): string {
  return runFormatter(root, ['--stdin-filepath', under(root, path)], text);
}

export function formatFiles(root: string, paths: readonly string[]): void {
  runFormatter(
    root,
    paths.map((path) => under(root, path)),
  );
}
