import { describe, expect, it } from 'bun:test';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  chooseFiles,
  constrainedMemory,
  filesWithoutTests,
  parallelism,
  parseTestArgs,
  partition,
  runTests,
  UNKNOWN_MEMORY_WORKERS,
  UsageError,
  WORKER_MEMORY,
} from './run-tests.js';
import { FP64, MOCKS, NO_INLINING, testGroups, type TestGroup } from './test-groups.js';

const suite = (name: string, tests: number): string =>
  `<testsuite name="${name}" file="${name}" tests="${tests}" assertions="0">\n</testsuite>\n`;

describe('filesWithoutTests', () => {
  it('names a file whose suite holds no test', () => {
    const junit = suite('src/a.test.ts', 0) + suite('src/b.test.ts', 2);
    expect(filesWithoutTests(junit)).toEqual(['src/a.test.ts']);
  });

  it('counts a file whose tests are all skipped as a file with tests', () => {
    expect(filesWithoutTests(suite('src/c.test.ts', 1))).toEqual([]);
  });

  it('ignores a describe block that holds no test', () => {
    const nested =
      '<testsuite name="a block" file="src/d.test.ts" tests="0" assertions="0">\n</testsuite>\n';
    expect(filesWithoutTests(nested)).toEqual([]);
  });
});

describe('parseTestArgs', () => {
  it('reads a shard from --shard I/N and from --shard=I/N', () => {
    expect(parseTestArgs(['--shard', '2/3']).shard).toEqual({ index: 2, count: 3 });
    expect(parseTestArgs(['--shard=2/3']).shard).toEqual({ index: 2, count: 3 });
  });

  it('reads named files, timings and the update flag', () => {
    const args = parseTestArgs(['--timings', 't.json', '--update-timings', 'src/a.test.ts']);
    expect(args).toEqual({
      shard: undefined,
      timings: 't.json',
      updateTimings: true,
      names: ['src/a.test.ts'],
    });
  });

  it.each(['0/3', '4/3', '1/0', 'x', '1', '1/2/3', '-1/2', '1.5/2'])(
    'refuses the shard %s',
    (shard) => {
      expect(() => parseTestArgs(['--shard', shard])).toThrow(UsageError);
      expect(() => parseTestArgs([`--shard=${shard}`])).toThrow('Invalid shard');
    },
  );

  it('refuses --update-timings without --timings', () => {
    expect(() => parseTestArgs(['--update-timings'])).toThrow('--update-timings needs --timings');
  });

  it('refuses an option it does not know', () => {
    expect(() => parseTestArgs(['--parallel=3'])).toThrow(UsageError);
  });
});

describe('chooseFiles', () => {
  const inventory = ['src/a.test.ts', 'src/b/a.test.ts', 'scripts/c.test.ts'];
  const root = '/repo';

  it('chooses the whole inventory when no file is named', () => {
    expect(chooseFiles(inventory, [], root)).toEqual(inventory);
  });

  it('matches a name by its exact path from the root, not by its tail', () => {
    expect(chooseFiles(inventory, ['src/a.test.ts'], root)).toEqual(['src/a.test.ts']);
    expect(() => chooseFiles(inventory, ['a.test.ts'], root)).toThrow('a.test.ts is not a test');
  });

  it('normalises ./, backslashes, absolute paths and repeats', () => {
    expect(
      chooseFiles(inventory, ['./scripts/c.test.ts', '/repo/src/a.test.ts', 'src/a.test.ts'], root),
    ).toEqual(['scripts/c.test.ts', 'src/a.test.ts']);
    expect(chooseFiles(inventory, ['src\\b\\a.test.ts'], '/repo')).toEqual(['src/b/a.test.ts']);
  });

  it('refuses a name that is not in the inventory, and names it', () => {
    expect(() => chooseFiles(inventory, ['src/a.test.ts', 'src/zzz.test.ts'], root)).toThrow(
      'src/zzz.test.ts is not a test file',
    );
  });

  it('refuses an empty inventory instead of running nothing', () => {
    expect(() => chooseFiles([], [], root)).toThrow('no test file');
  });
});

describe('partition', () => {
  const files = Array.from(
    { length: 11 },
    (_, at) => `src/f${String(at).padStart(2, '0')}.test.ts`,
  );

  it.each([1, 2, 3, 5, 11, 14])('puts each file in exactly one of %i shards', (count) => {
    const shards = Array.from({ length: count }, (_, at) =>
      partition(files, { index: at + 1, count }),
    );
    expect(shards.flat().sort()).toEqual(files);
    expect(new Set(shards.flat()).size).toBe(files.length);
  });

  it('is the same for a shuffled list', () => {
    const shuffled = [...files].reverse();
    expect(partition(shuffled, { index: 2, count: 3 })).toEqual(
      partition(files, { index: 2, count: 3 }),
    );
  });

  it('leaves the shards after the first empty for a single file', () => {
    const one = ['src/only.test.ts'];
    expect(partition(one, { index: 1, count: 3 })).toEqual(one);
    expect(partition(one, { index: 2, count: 3 })).toEqual([]);
    expect(partition(one, { index: 3, count: 3 })).toEqual([]);
  });

  it('balances by the timings, and still covers each file once', () => {
    const timings = {
      'src/a.test.ts': 100,
      'src/b.test.ts': 90,
      'src/c.test.ts': 10,
      'src/d.test.ts': 5,
    };
    const list = Object.keys(timings);
    const first = partition(list, { index: 1, count: 2 }, timings);
    const second = partition(list, { index: 2, count: 2 }, timings);
    expect([...first, ...second].sort()).toEqual(list);
    expect(first).toEqual(['src/a.test.ts', 'src/d.test.ts']);
    expect(second).toEqual(['src/b.test.ts', 'src/c.test.ts']);
  });

  it('counts a file with no timing as the mean of the known ones', () => {
    const timings = { 'src/a.test.ts': 100, 'src/b.test.ts': 100 };
    const list = ['src/a.test.ts', 'src/b.test.ts', 'src/new.test.ts'];
    const shards = [1, 2].map((index) => partition(list, { index, count: 2 }, timings));
    expect(shards.flat().sort()).toEqual(list);
    expect(shards.map((shard) => shard.length).sort()).toEqual([1, 2]);
  });
});

describe('testGroups', () => {
  const all = ['src/a.test.ts', 'src/b.test.ts', MOCKS[0]!, FP64[0]!, NO_INLINING[0]!];

  it('keeps each listed file out of the shared group and in its own', () => {
    const groups = testGroups(all);
    expect(groups.find((group) => group.name === 'shared')!.files).toEqual([
      'src/a.test.ts',
      'src/b.test.ts',
    ]);
    const owners = (file: string): string[] =>
      groups.filter((group) => group.files.includes(file)).map((group) => group.name);
    expect(owners(FP64[0]!)).toEqual(['fp64']);
    expect(owners(NO_INLINING[0]!)).toEqual(['no-inlining']);
    expect(owners(MOCKS[0]!).length).toBeGreaterThan(0);
  });

  it('shares nothing but the shared files without isolation', () => {
    for (const group of testGroups(all))
      expect(group.isolate).toBe(
        group.name === 'shared' || group.name === 'no-inlining' ? false : true,
      );
  });
});

describe('parallelism', () => {
  const machine = { cpus: 4, memory: undefined, setting: undefined };

  it('takes the count of TYPESHADE_TEST_PARALLEL first', () => {
    expect(parallelism({ ...machine, memory: 64 * WORKER_MEMORY, setting: '1' })).toBe(1);
    expect(parallelism({ ...machine, setting: '7' })).toBe(7);
  });

  it('refuses a setting that is not a positive integer', () => {
    for (const setting of ['0', '-2', '1.5', 'two', ''])
      expect(() => parallelism({ ...machine, setting })).toThrow(UsageError);
  });

  it('gives one worker for each 4 GiB of the memory, and no more than the CPUs', () => {
    expect(parallelism({ ...machine, memory: 16 * 2 ** 30 - 1 })).toBe(3);
    expect(parallelism({ ...machine, memory: 64 * 2 ** 30 })).toBe(4);
    expect(parallelism({ ...machine, memory: 2 ** 30 })).toBe(1);
    expect(parallelism({ ...machine, cpus: 0, memory: 64 * 2 ** 30 })).toBe(1);
  });

  it('gives 2 workers, or fewer CPUs, when no memory limit is known', () => {
    expect(parallelism(machine)).toBe(UNKNOWN_MEMORY_WORKERS);
    expect(parallelism({ ...machine, cpus: 1 })).toBe(1);
  });
});

describe('constrainedMemory', () => {
  const unread = (): string => {
    throw new Error('no cgroup');
  };

  it('takes the limit that the process reports', () => {
    expect(constrainedMemory(() => 8 * 2 ** 30, unread)).toBe(8 * 2 ** 30);
  });

  it('reads the cgroup memory.max when the process reports no limit', () => {
    for (const reported of [undefined, 0, 2 ** 63])
      expect(
        constrainedMemory(
          () => reported,
          () => '4294967296\n',
        ),
      ).toBe(2 ** 32);
  });

  it('knows no limit for an unlimited cgroup or none at all', () => {
    expect(
      constrainedMemory(
        () => undefined,
        () => 'max\n',
      ),
    ).toBeUndefined();
    expect(constrainedMemory(() => undefined, unread)).toBeUndefined();
  });
});

describe('runTests', () => {
  const inventory = ['src/a.test.ts', 'src/b.test.ts', 'src/c.test.ts', 'src/m.test.ts'];
  const groups = (all: readonly string[]): TestGroup[] => [
    {
      name: 'shared',
      files: all.filter((file) => file !== 'src/m.test.ts'),
      isolate: false,
      preload: [],
    },
    { name: 'mocks', files: ['src/m.test.ts'], isolate: true, preload: ['p.ts'] },
  ];
  const suite = (file: string, tests = 1): string =>
    `<testsuite name="${file}" file="${file}" tests="${tests}" assertions="0">\n</testsuite>\n`;

  interface Run {
    status: number;
    calls: string[][];
    listed: string[][];
    log: string[];
    scratch: string[];
  }

  function run(
    argv: string[],
    report: (listed: string[], at: number) => string | undefined = (listed) =>
      listed.map((file) => suite(file)).join(''),
    codes: (number | null)[] = [],
  ): Run {
    const calls: string[][] = [];
    const listed: string[][] = [];
    const log: string[] = [];
    const scratch: string[] = [];
    const status = runTests(argv, {
      root: '/repo',
      inventory,
      groups,
      machine: { cpus: 3, memory: 64 * WORKER_MEMORY, setting: undefined },
      log: (message) => log.push(message),
      spawn: (flags) => {
        const at = calls.length;
        calls.push(flags);
        const from = flags.find((flag) => flag.startsWith('--files-from='))!.slice(13);
        const files = readFileSync(from, 'utf8').trim().split('\n');
        listed.push(files);
        const out = flags.find((flag) => flag.startsWith('--reporter-outfile='))!.slice(19);
        scratch.push(dirname(out));
        const text = report(files, at);
        if (text !== undefined) writeFileSync(out, text);
        return codes[at] ?? 0;
      },
    });
    return { status, calls, listed, log, scratch };
  }

  it('runs each group once with its own files, flags and no --shard', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.listed).toEqual([
      ['src/a.test.ts', 'src/b.test.ts', 'src/c.test.ts'],
      ['src/m.test.ts'],
    ]);
    const [shared, mocks] = result.calls;
    expect(shared).toContain('--no-isolate');
    expect(mocks).not.toContain('--no-isolate');
    expect(mocks).toContain('p.ts');
    for (const flags of result.calls) {
      expect(flags.some((flag) => flag.startsWith('--shard'))).toBe(false);
      expect(flags).toContain('--parallel=3');
    }
  });

  it('cuts the whole list once, so each file runs in exactly one shard', () => {
    const ran = [1, 2, 3].flatMap((index) => run(['--shard', `${index}/3`]).listed.flat());
    expect(ran.sort()).toEqual(inventory);
  });

  it('skips a group that has no file in the shard, and runs nothing for an empty shard', () => {
    const only = run(['--shard=1/3', 'src/m.test.ts']);
    expect(only.listed).toEqual([['src/m.test.ts']]);
    const empty = run(['--shard=3/3', 'src/m.test.ts']);
    expect(empty.calls).toEqual([]);
    expect(empty.status).toBe(0);
  });

  it('passes the timings file on and asks for an update when told to', () => {
    const result = run(['--timings', 'timings.json', '--update-timings', 'src/a.test.ts']);
    expect(result.calls[0]).toContain('--timings=timings.json');
    expect(result.calls[0]).toContain('--update-timings');
  });

  it('refuses a named file that is not in the inventory', () => {
    expect(() => run(['src/missing.test.ts'])).toThrow('src/missing.test.ts is not a test file');
  });

  it('fails a group that wrote no report, only because it had files', () => {
    const result = run([], (_listed, at) => (at === 0 ? undefined : suite('src/m.test.ts')));
    expect(result.status).toBe(1);
    expect(result.log.join('\n')).toContain('group shared wrote no report');
    const skipped = run(['--shard=3/3', 'src/m.test.ts'], () => undefined);
    expect(skipped.status).toBe(0);
  });

  it('returns the first failing status and still reads the later reports', () => {
    const result = run([], undefined, [3, 5]);
    expect(result.status).toBe(3);
    expect(result.calls.length).toBe(2);
  });

  it('fails a file whose suite holds no test', () => {
    const result = run([], (listed) =>
      listed.map((file) => suite(file, file === 'src/b.test.ts' ? 0 : 1)).join(''),
    );
    expect(result.status).toBe(1);
    expect(result.log.join('\n')).toContain('src/b.test.ts has no test');
  });

  it('removes its scratch directory, also after a failure', () => {
    const result = run([], undefined, [1, 0]);
    expect(result.status).toBe(1);
    for (const dir of result.scratch) expect(existsSync(join(dir))).toBe(false);
  });

  it('removes its scratch directory when a group throws', () => {
    let scratch = '';
    expect(() =>
      runTests([], {
        root: '/repo',
        inventory,
        groups,
        log: () => {},
        spawn: (flags) => {
          scratch = dirname(flags.find((flag) => flag.startsWith('--files-from='))!.slice(13));
          throw new Error('spawn failed');
        },
      }),
    ).toThrow('spawn failed');
    expect(scratch).not.toBe('');
    expect(existsSync(scratch)).toBe(false);
  });
});
