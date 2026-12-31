// Usage: bun scripts/run-tests.ts [--shard I/N] [--timings FILE [--update-timings]] [test files...]
//
// Runs the test files of src/, scripts/, examples/ and packages/ (or the ones named), one `bun test`
// process for each group of scripts/test-groups.ts, and for the group `node` one `node --test`
// process for each file, with `bun:test` resolved to `scripts/node/bun-test.mjs`. Each run writes
// a junit report, and a file whose report counts no test fails the run. Exit code: 2 for a wrong
// argument, else the first failing run's, else 0.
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
//
// Workers: each `bun test` gets `--parallel=N` (`parallelism` below). `TYPESHADE_TEST_PARALLEL=N`
// sets N; else N is one worker for each 4 GiB of the memory the process may use, at most the CPUs.
//
// Batches: one `bun test` takes at most `FILES_PER_WORKER` files for each of its workers. A group
// with more files runs as several `bun test` processes, one after another: file k of the group goes
// to batch k mod B. A worker keeps the modules of every file it ran, and its memory does not
// shrink, so the batch bounds it (2026-12-22, Bun 1.5.0, one worker without isolation: 50 compiler
// test files 0.8 GB, 149 files 2.5 GB, 220 files 4.0 GB, 634 files 5.9 GB). Each batch writes its
// own junit report, and each report is read as above.
//
// Shaders: with `TYPESHADE_TEST_SHADERS=DIR` each `bun test` records in DIR every program that
// `compile()` accepts, with its WGSL and GLSL (`scripts/test-shaders/record.ts`). The test shader gate
// (`scripts/test-shaders.ts`) hands them to Tint and WebGL2.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { type Runner, type TestGroup, testGroups } from './test-groups.js';
import { testFiles } from './test-inventory.js';

const TIMEOUT_MS = 90_000;
export const SHADER_RECORDER = './scripts/test-shaders/record.ts';
export const FILES_PER_WORKER = 100;

const GIB = 2 ** 30;
export const WORKER_MEMORY = 4 * GIB;
export const UNKNOWN_MEMORY_WORKERS = 2;
const NO_LIMIT = 2 ** 62;
const CGROUP_MEMORY_MAX = '/sys/fs/cgroup/memory.max';

/** What decides the number of workers: the CPUs, the memory the process may use, and the setting. */
export interface Machine {
  readonly cpus: number;
  readonly memory: number | undefined;
  readonly setting: string | undefined;
}

/**
 * The `--parallel` count of each `bun test`: `TYPESHADE_TEST_PARALLEL` when it is set, else one
 * worker for each 4 GiB of the memory the process may use and no more than the CPUs. With no
 * known limit (no `process.constrainedMemory()`, no cgroup `memory.max`) it is 2, never a count
 * from the machine's total memory, which a container does not give to its processes.
 */
export function parallelism(machine: Machine): number {
  if (machine.setting !== undefined) {
    const count = Number(machine.setting);
    if (!Number.isSafeInteger(count) || count < 1)
      throw new UsageError(
        `TYPESHADE_TEST_PARALLEL is "${machine.setting}"; expected a positive integer.`,
      );
    return count;
  }
  const cpus = Math.max(1, machine.cpus);
  if (machine.memory === undefined) return Math.min(cpus, UNKNOWN_MEMORY_WORKERS);
  return Math.max(1, Math.min(cpus, Math.floor(machine.memory / WORKER_MEMORY)));
}

const isLimit = (bytes: number): boolean => Number.isFinite(bytes) && bytes > 0 && bytes < NO_LIMIT;

const reportedLimit = (): number | undefined =>
  (process as { constrainedMemory?: () => number | undefined }).constrainedMemory?.();

/** The memory this process may use: `process.constrainedMemory()`, else cgroup v2 `memory.max`. */
export function constrainedMemory(
  reportedBytes: () => number | undefined = reportedLimit,
  readLimit: () => string = () => readFileSync(CGROUP_MEMORY_MAX, 'utf8'),
): number | undefined {
  const reported = reportedBytes();
  if (reported !== undefined && isLimit(reported)) return reported;
  try {
    const limit = Number(readLimit().trim());
    return isLimit(limit) ? limit : undefined;
  } catch {
    return undefined;
  }
}

function thisMachine(): Machine {
  return {
    cpus: availableParallelism(),
    memory: constrainedMemory(),
    setting: process.env.TYPESHADE_TEST_PARALLEL,
  };
}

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

/** The number of tests in a report of Node's junit reporter, or undefined when it states none. */
export function nodeReportTests(junit: string): number | undefined {
  const stated = /<!-- tests (\d+) -->/.exec(junit);
  return stated === null ? undefined : Number(stated[1]);
}

export function parseShard(value: string): Shard {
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
  /** Runs `bun` or `node` with the flags and returns its exit status. */
  readonly spawn?: (flags: string[], runner: Runner) => number | null;
  readonly log?: (message: string) => void;
  readonly machine?: Machine;
}

export const NODE_FLAGS: readonly string[] = [
  '--disable-warning=ExperimentalWarning',
  '--experimental-test-module-mocks',
  '--import',
  './scripts/node/register.mjs',
  '--import',
  './scripts/node/bun-test-shim.mjs',
];

function spawnRunner(flags: string[], runner: Runner): number | null {
  const command = runner === 'node' ? 'node' : process.execPath;
  return spawnSync(command, flags, { stdio: 'inherit' }).status;
}

interface GroupRun {
  readonly group: TestGroup;
  readonly files: readonly string[];
  readonly scratch: string;
  readonly args: TestArgs;
  readonly workers: number;
  readonly spawn: (flags: string[], runner: Runner) => number | null;
  readonly log: (message: string) => void;
  readonly fail: (code: number | null) => void;
}

/** The `bun test` batches of a group: at most `FILES_PER_WORKER` files for each worker, file k in batch k mod B. */
export function batches(files: readonly string[], workers: number): string[][] {
  const count = Math.max(1, Math.ceil(files.length / (workers * FILES_PER_WORKER)));
  const cut: string[][] = Array.from({ length: count }, () => []);
  files.forEach((file, at) => cut[at % count]!.push(file));
  return cut;
}

function runBunGroup(run: GroupRun): void {
  const cut = batches(run.files, run.workers);
  cut.forEach((files, at) =>
    runBunBatch(run, files, cut.length === 1 ? run.group.name : `${run.group.name}-${at + 1}`),
  );
}

function runBunBatch(
  { group, scratch, args, workers, spawn, log, fail }: GroupRun,
  files: readonly string[],
  name: string,
): void {
  const list = join(scratch, `${name}.txt`);
  writeFileSync(list, `${files.join('\n')}\n`);
  const report = join(scratch, `${name}.xml`);
  const recorder = process.env.TYPESHADE_TEST_SHADERS ? [SHADER_RECORDER] : [];
  const flags = [
    'test',
    '--reporter=junit',
    `--reporter-outfile=${report}`,
    `--timeout=${TIMEOUT_MS}`,
    `--parallel=${workers}`,
    ...(group.isolate ? [] : ['--no-isolate']),
    ...[...group.preload, ...recorder].flatMap((file) => ['--preload', file]),
    ...(args.timings === undefined ? [] : [`--timings=${args.timings}`]),
    ...(args.updateTimings ? ['--update-timings'] : []),
    `--files-from=${list}`,
  ];
  log(`run-tests: group ${name}, ${files.length} files, ${workers} workers`);
  const code = spawn(flags, 'bun');
  if (code !== 0) fail(code);
  if (!existsSync(report)) {
    log(`run-tests: group ${name} wrote no report, so its files are not counted`);
    fail(1);
    return;
  }
  const empty = filesWithoutTests(readFileSync(report, 'utf8'));
  for (const file of empty) log(`run-tests: ${file} has no test`);
  if (empty.length > 0) fail(1);
}

function runNodeGroup({ group, files, scratch, spawn, log, fail }: GroupRun): void {
  log(`run-tests: group ${group.name}, ${files.length} files, one node --test process each`);
  files.forEach((file, at) => {
    const report = join(scratch, `${group.name}-${at}.xml`);
    const flags = [
      ...NODE_FLAGS,
      ...group.preload.flatMap((preload) => ['--import', preload]),
      '--test',
      '--test-reporter=spec',
      '--test-reporter-destination=stdout',
      '--test-reporter=junit',
      `--test-reporter-destination=${report}`,
      file,
    ];
    const code = spawn(flags, 'node');
    if (code !== 0) fail(code);
    if (!existsSync(report)) {
      log(`run-tests: ${file} wrote no report, so its tests are not counted`);
      fail(1);
      return;
    }
    if ((nodeReportTests(readFileSync(report, 'utf8')) ?? 0) > 0) return;
    log(`run-tests: ${file} has no test`);
    fail(1);
  });
}

/** Runs the tests the arguments choose and returns the exit code. Throws `UsageError` for a wrong argument. */
export function runTests(argv: readonly string[], deps: Deps): number {
  const args = parseTestArgs(argv);
  const log = deps.log ?? ((message: string) => console.error(message));
  const spawn = deps.spawn ?? spawnRunner;
  const chosen = chooseFiles(deps.inventory ?? testFiles(deps.root), args.names, deps.root);
  const timings = args.timings === undefined ? {} : readTimings(args.timings);
  const workers = parallelism(deps.machine ?? thisMachine());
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
      const run: GroupRun = { group, files, scratch, args, workers, spawn, log, fail };
      if (group.runner === 'node') runNodeGroup(run);
      else runBunGroup(run);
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
