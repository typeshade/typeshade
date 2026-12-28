import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'bun:test';

interface Github {
  ref: string;
  event_name: string;
  run_attempt: number;
  run_id: number;
}

const read = (file: string): string =>
  readFileSync(resolve(import.meta.dirname, '../.github/workflows', file), 'utf8');

function concurrency(file: string, github: Github): { group: string; cancel: boolean } {
  const block = /^concurrency:\n  group: (.+)\n  cancel-in-progress: (.+)$/m.exec(read(file));
  if (block === null) throw new Error(`${file} has no concurrency block of two lines`);
  const fill = (text: string): string =>
    text.replace(/\$\{\{(.+?)\}\}/g, (_, expression: string) =>
      String(new Function('github', `return ${expression}`)(github)),
    );
  return { group: fill(block[1]!), cancel: fill(block[2]!) === 'true' };
}

const main = 'refs/heads/main';
const push: Github = { ref: main, event_name: 'push', run_attempt: 1, run_id: 1 };

const notReplacedByAPush: [string, Github][] = [
  ['a dispatch on main', { ...push, event_name: 'workflow_dispatch', run_id: 2 }],
  ['the schedule', { ...push, event_name: 'schedule', run_id: 3 }],
  ['a dry run of publish.yml on main', { ...push, event_name: 'workflow_dispatch', run_id: 4 }],
  ['a re-run of a push to main', { ...push, run_attempt: 2 }],
  ['a release through publish.yml', { ...push, event_name: 'release', ref: 'refs/tags/v1.0.0' }],
  ['a pull request', { ...push, event_name: 'pull_request', ref: 'refs/pull/7/merge' }],
  ['a dispatch on a branch', { ...push, event_name: 'workflow_dispatch', ref: 'refs/heads/topic' }],
];

describe.each(['ci.yml', 'package-smoke.yml', 'downstream.yml'])('concurrency of %s', (file) => {
  const mainline = concurrency(file, push);

  it('puts every push to main in one group and cancels no run in progress', () => {
    expect(concurrency(file, { ...push, run_id: 9 })).toEqual(mainline);
    expect(mainline.cancel).toBe(false);
  });

  it.each(notReplacedByAPush)('keeps %s out of the group of main', (_, github) => {
    expect(concurrency(file, github).group).not.toBe(mainline.group);
  });

  it('gives a pull request one group that a newer push to its branch cancels', () => {
    const pull: Github = { ...push, event_name: 'pull_request', ref: 'refs/pull/7/merge' };
    const first = concurrency(file, pull);
    expect(concurrency(file, { ...pull, run_id: 9 })).toEqual(first);
    expect(first.group).toEndWith('-refs/pull/7/merge');
    expect(first.cancel).toBe(true);
  });
});
