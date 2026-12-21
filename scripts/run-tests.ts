// Usage: bun scripts/run-tests.ts [--shard I/N] [--timings FILE [--update-timings]] [test files...]
//
// Runs the test files of src/, scripts/ and examples/ (or the ones named), one `bun test` process
// for each group of scripts/test-groups.ts. Exit code: 2 for a wrong argument, else the first
// failing group's, else 0.
//
// Named files: each is a path relative to the root (`./` and `\` are normalised) and must be in
// the inventory of scripts/test-inventory.ts. A name that is not there is an error. With no name,
// every file of the inventory runs. A run that chooses no file is an error.
//
// Shards: `--shard I/N` (or `--shard=I/N`) takes the I-th of N parts of the whole chosen list,
// cut once, before the groups. Without `--timings` the sorted list goes round-robin: file k goes
// to shard k mod N + 1. With `--timings FILE` (the JSON that `bun test --update-timings` writes) the
// files go, slowest first, to the shard with the least time so far; a file with no timing counts as
// the mean of the known ones. Both ways each file is in exactly one shard. Each shard then splits
// its files into the groups, and a group with no file in the shard is skipped.
//
// Timings: `--timings FILE` is also passed to each `bun test`, which then starts the slowest files
// first. `--update-timings` makes each `bun test` write the measured durations into FILE, merged
// with what it read. It needs `--timings`.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { type TestGroup, testGroups } from './test-groups.js';
import { testFiles, TEST_TREES } from './test-inventory.js';

export { TEST_TREES };

const TIMEOUT_MS = 90_000;

export class UsageError extends Error {}

export interface Shard {
  readonly index: number;
  readonly count: number;
}

export interface TestArgs {
  readonly shard: Shard | undefined;
  readonly timings: string | undefined;
  readonly updateTimings: boolean;
  readonly names: readonly string[];
}

export function filesWithoutTests(junit: string): string[] {
  const suites = junit.matchAll(/<testsuite name="([^"]*)" file="([^"]*)" tests="(\d+)"/g);
  return [...suites].filter((m) => m[1] === m[2] && m[3] === '0').map((m) => m[1]!);
}

function parseShard(value: string): Shard {
  const match = /^([1-9]\d*)\/([1-9]\d*)$/.exec(value);
  const index = Number(match?.[1]);
  const count = Number(match?.[2]);
  if (!Number.isSafeInteger(index) || !Number.isSafeInteger(count) || index > count)
    throw new UsageError(`Invalid shard "${value}"; expected positive integers I/N with I <= N.`);
  return { index, count };
}

export function parseTestArgs(argv: readonly string[]): TestArgs {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      allowPositionals: true,
      options: {
        shard: { type: 'string' },
        timings: { type: 'string' },
        'update-timings': { type: 'boolean' },
      },
    });
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : String(error));
  }
  const { shard, timings, 'update-timings': updateTimings } = parsed.values;
  if (updateTimings === true && timings === undefined)
    throw new UsageError('--update-timings needs --timings FILE.');
  return {
    shard: shard === undefined ? undefined : parseShard(shard),
    timings,
    updateTimings: updateTimings === true,
    names: parsed.positionals,
  };
}

const slash = (path: string): string => path.replaceAll('\\', '/');

/** The files to run: the ones named, each by its exact path from the root, else the whole inventory. */
export function chooseFiles(
  inventory: readonly string[],
  names: readonly string[],
  root: string,
): string[] {
  if (inventory.length === 0) throw new UsageError('The inventory holds no test file.');
  if (names.length === 0) return [...inventory];
  const known = new Set(inventory);
  const chosen = new Set<string>();
  for (const name of names) {
    const path = slash(relative(root, resolve(root, name)));
    if (!known.has(path)) throw new UsageError(`${name} is not a test file of the inventory.`);
    chosen.add(path);
  }
  return [...chosen].sort();
}

export type Timings = Readonly<Record<string, number>>;

/** The durations that `bun test --update-timings` wrote; a missing file holds none. */
export function readTimings(file: string): Timings {
  if (!existsSync(file)) return {};
  const parsed = JSON.parse(readFileSync(file, 'utf8')) as { files?: Timings };
  return parsed.files ?? {};
}

/** The files of shard `shard`: every file is in exactly one of the `count` shards. */
export function partition(files: readonly string[], shard: Shard, timings: Timings = {}): string[] {
  const sorted = [...new Set(files)].sort();
  const known = sorted.filter((file) => timings[file] !== undefined);
  if (known.length === 0) return sorted.filter((_, at) => at % shard.count === shard.index - 1);
  const mean = known.reduce((sum, file) => sum + timings[file]!, 0) / known.length;
  const cost = (file: string): number => timings[file] ?? mean;
  const load = Array.from({ length: shard.count }, () => 0);
  const taken: string[][] = load.map(() => []);
  const slowestFirst = [...sorted].sort((a, b) => cost(b) - cost(a) || a.localeCompare(b));
  for (const file of slowestFirst) {
    const target = load.indexOf(Math.min(...load));
    load[target]! += cost(file);
    taken[target]!.push(file);
  }
  return taken[shard.index - 1]!.sort();
}

export interface Deps {
  readonly root: string;
  readonly inventory?: readonly string[];
  readonly groups?: (all: readonly string[]) => readonly TestGroup[];
  /** Runs `bun` with the flags and returns its exit status. */
  readonly spawn?: (flags: string[]) => number | null;
  readonly log?: (message: string) => void;
}

function spawnBun(flags: string[]): number | null {
  return spawnSync(process.execPath, flags, { stdio: 'inherit' }).status;
}

/** Runs the tests the arguments choose and returns the exit code. Throws `UsageError` for a wrong argument. */
export function runTests(argv: readonly string[], deps: Deps): number {
  const args = parseTestArgs(argv);
  const log = deps.log ?? ((message: string) => console.error(message));
  const spawn = deps.spawn ?? spawnBun;
  const chosen = chooseFiles(deps.inventory ?? testFiles(deps.root), args.names, deps.root);
  const timings = args.timings === undefined ? {} : readTimings(args.timings);
  const mine = new Set(args.shard === undefined ? chosen : partition(chosen, args.shard, timings));
  const scratch = mkdtempSync(join(tmpdir(), 'run-tests-'));
  let status = 0;
  const fail = (code: number | null): void => {
    if (status === 0) status = code ?? 1;
  };
  try {
    for (const group of (deps.groups ?? testGroups)(chosen)) {
      const files = group.files.filter((file) => mine.has(file));
      if (files.length === 0) continue;
      const list = join(scratch, `${group.name}.txt`);
      writeFileSync(list, `${files.join('\n')}\n`);
      const report = join(scratch, `${group.name}.xml`);
      const flags = [
        'test',
        '--reporter=junit',
        `--reporter-outfile=${report}`,
        `--timeout=${TIMEOUT_MS}`,
        '--parallel',
        ...(group.isolate ? [] : ['--no-isolate']),
        ...group.preload.flatMap((file) => ['--preload', file]),
        ...(args.timings === undefined ? [] : [`--timings=${args.timings}`]),
        ...(args.updateTimings ? ['--update-timings'] : []),
        `--files-from=${list}`,
      ];
      log(`run-tests: group ${group.name}, ${files.length} files`);
      const code = spawn(flags);
      if (code !== 0) fail(code);
      if (!existsSync(report)) {
        log(`run-tests: group ${group.name} wrote no report, so its files are not counted`);
        fail(1);
        continue;
      }
      const empty = filesWithoutTests(readFileSync(report, 'utf8'));
      for (const file of empty) log(`run-tests: ${file} has no test`);
      if (empty.length > 0) fail(1);
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  return status;
}

if (import.meta.main) {
  try {
    process.exitCode = runTests(process.argv.slice(2), { root: process.cwd() });
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    console.error(`run-tests: ${error.message}`);
    process.exitCode = 2;
  }
}
