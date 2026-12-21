import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export interface Numbers {
  bytes: number;
  split: { initial: number; total: number };
}

export const FACTOR = 1.03;
const CEILING_PATH = 'scripts/bundle-ceiling.json';
const BUDGET_PATH = 'scripts/bundle-budget.json';

export const ceilingOf = (value: number): number => Math.floor((value * 103) / 100);

export const ceilingsOf = (measured: Record<string, Numbers>): Record<string, Numbers> =>
  Object.fromEntries(
    Object.entries(measured).map(([name, n]) => [
      name,
      {
        bytes: ceilingOf(n.bytes),
        split: { initial: ceilingOf(n.split.initial), total: ceilingOf(n.split.total) },
      },
    ]),
  );

export const parseGateOutput = (
  stdout: string,
  names: readonly string[],
): Record<string, Numbers> => {
  const found: Record<string, Numbers> = {};
  const missing: string[] = [];
  for (const name of names) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    const bytes = new RegExp(
      `^${escaped}: \\d+ modules, .*?; (\\d+) bytes minified and gzipped`,
      'm',
    ).exec(stdout);
    const split = new RegExp(
      `^${escaped} split: initial (\\d+), deferred \\d+, aggregate (\\d+) gzip bytes`,
      'm',
    ).exec(stdout);
    if (bytes === null || split === null) missing.push(name);
    else
      found[name] = {
        bytes: Number(bytes[1]),
        split: { initial: Number(split[1]), total: Number(split[2]) },
      };
  }
  if (missing.length > 0)
    throw new Error(`the gate output has no numbers for ${missing.join(', ')}`);
  return found;
};

const flat = (n: Numbers | undefined): Array<[string, number | undefined]> => [
  ['bytes', n?.bytes],
  ['split.initial', n?.split.initial],
  ['split.total', n?.split.total],
];

const run = (command: string, args: string[]): string => {
  const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(' ')} exited ${result.status}\n${result.stdout}${result.stderr}`,
    );
  }
  return result.stdout;
};

const main = (): number => {
  const dirty = run('git', ['status', '--porcelain'])
    .split('\n')
    .filter((line) => line !== '' && line.slice(3) !== CEILING_PATH);
  if (dirty.length > 0) {
    console.error(
      `The tree is dirty. The reference must be a commit. Commit or stash:\n${dirty.join('\n')}`,
    );
    return 1;
  }
  const budgets = JSON.parse(readFileSync(BUDGET_PATH, 'utf8')) as Record<string, unknown>;
  const measured = parseGateOutput(
    run('node', [
      '--experimental-transform-types',
      '--disable-warning=ExperimentalWarning',
      '--import',
      './scripts/node/register.mjs',
      'scripts/bundle-boundary.ts',
    ]),
    Object.keys(budgets),
  );
  const before = (
    JSON.parse(readFileSync(CEILING_PATH, 'utf8')) as { ceilings: Record<string, Numbers> }
  ).ceilings;
  const ceilings = ceilingsOf(measured);
  const next = {
    reference: run('git', ['rev-parse', 'HEAD']).trim(),
    date: new Date().toISOString().slice(0, 10),
    factor: FACTOR,
    measured,
    ceilings,
  };
  writeFileSync(CEILING_PATH, `${JSON.stringify(next, null, 2)}\n`);
  run('bunx', ['prettier', '--write', CEILING_PATH]);
  for (const name of Object.keys(ceilings)) {
    const old = flat(before[name]);
    flat(ceilings[name]).forEach(([key, value], i) =>
      console.log(`${name} ${key}: ceiling ${old[i]![1] ?? 'none'} -> ${value}`),
    );
  }
  console.log(`${CEILING_PATH}: reference ${next.reference}, date ${next.date}.`);
  return 0;
};

if (import.meta.main === true || process.argv[1] === fileURLToPath(import.meta.url))
  process.exit(main());
