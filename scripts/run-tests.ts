// Usage: bun scripts/run-tests.ts [--shard I/N] [--timings FILE] [test files...]
// Runs the test files of src/, scripts/ and examples/ (or the ones named), one `bun test` process
// for each group of scripts/test-groups.ts. Exit code: the first failing group's, else 0.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testGroups } from './test-groups.js';

const TIMEOUT_MS = 90_000;
export const TEST_TREES = ['src', 'scripts', 'examples'] as const;

export function allTestFiles(root: string): string[] {
  const found: string[] = [];
  for (const tree of TEST_TREES) {
    for (const path of new Bun.Glob(`${tree}/**/*.test.ts`).scanSync({ cwd: root })) {
      if (!path.includes('node_modules/')) found.push(path);
    }
  }
  return found.sort();
}

function option(args: string[], name: string): string | undefined {
  const at = args.indexOf(name);
  return at < 0 ? undefined : args[at + 1];
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const shard = option(args, '--shard');
  const timings = option(args, '--timings');
  const named = args.filter((arg, at) => !arg.startsWith('--') && !args[at - 1]?.startsWith('--'));
  const root = process.cwd();
  const all = allTestFiles(root);
  const chosen = named.length === 0 ? all : all.filter((f) => named.some((n) => f.endsWith(n)));
  const scratch = mkdtempSync(join(tmpdir(), 'run-tests-'));
  let status = 0;
  for (const group of testGroups(chosen)) {
    const files = group.files.filter((f) => chosen.includes(f));
    if (files.length === 0) continue;
    const list = join(scratch, `${group.name}.txt`);
    writeFileSync(list, `${files.join('\n')}\n`);
    const flags = [
      'test',
      `--timeout=${TIMEOUT_MS}`,
      `--parallel=${navigator.hardwareConcurrency}`,
      ...(group.isolate ? [] : ['--no-isolate']),
      ...group.preload.flatMap((file) => ['--preload', file]),
      ...(shard ? [`--shard=${shard}`] : []),
      ...(timings ? [`--timings=${timings}`] : []),
      `--files-from=${list}`,
    ];
    console.error(`run-tests: group ${group.name}, ${files.length} files`);
    const result = spawnSync(process.execPath, flags, { stdio: 'inherit' });
    if (result.status !== 0 && status === 0) status = result.status ?? 1;
  }
  process.exit(status);
}
