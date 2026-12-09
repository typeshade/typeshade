// A merge commit is charged with what the resolver wrote beyond both parents, never with a
// conflict marker (scripts/merge-resolution.ts). Each case builds a small repository with a real
// conflict and reads the rules `scripts/changes.ts` charges the staged resolution with.
import { afterAll, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { settleConflicts } from './merge-resolution.js';

const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

const DESIGN = 'docs/language-design.md';

const design = (middle: string[], last = 'three.'): string =>
  [
    '## 1. Intro',
    '',
    '**Rule 1.1.** one.',
    '',
    '**Rule 1.2.** two.',
    '',
    ...middle,
    '## 2. Next',
    '',
    `**Rule 2.1.** ${last}`,
    '',
  ].join('\n');

const BRANCH_RULE = '**Rule 1.3.** branch rule.';
const MAIN_RULE = '**Rule 1.4.** main rule.';

function git(root: string, ...args: string[]): string {
  return execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

function conflictedMerge(style: 'merge' | 'diff3'): string {
  const dir = mkdtempSync(join(tmpdir(), 'typeshade merge resolution '));
  dirs.push(dir);
  const root = join(dir, 'repository');
  mkdirSync(join(root, 'docs'), { recursive: true });
  git(root, 'init', '--quiet', '--initial-branch=main');
  for (const [key, value] of [
    ['user.name', 'Merge fixture'],
    ['user.email', 'fixture@example.invalid'],
    ['commit.gpgsign', 'false'],
    ['core.autocrlf', 'false'],
    ['core.hooksPath', join(dir, 'empty-hooks')],
    ['merge.conflictStyle', style],
  ] as const)
    git(root, 'config', key, value);
  const write = (text: string): void => writeFileSync(join(root, DESIGN), text);
  write(design([]));
  git(root, 'add', '.');
  git(root, 'commit', '--quiet', '-m', 'base');
  git(root, 'checkout', '--quiet', '-b', 'topic');
  write(design([BRANCH_RULE, '']));
  git(root, 'commit', '--quiet', '-am', 'topic');
  git(root, 'checkout', '--quiet', 'main');
  write(design([MAIN_RULE, '']));
  git(root, 'commit', '--quiet', '-am', 'main');
  git(root, 'checkout', '--quiet', 'topic');
  try {
    git(root, 'merge', '--no-commit', '--no-ff', 'main');
  } catch {
    /* The merge conflicts; MERGE_HEAD stays. */
  }
  expect(git(root, 'show', ':2:' + DESIGN)).toContain(BRANCH_RULE);
  return root;
}

function chargedRules(root: string, resolution: string): string[] {
  writeFileSync(join(root, DESIGN), resolution);
  git(root, 'add', DESIGN);
  const probe = join(root, '..', 'probe.ts');
  const here = (name: string): string => pathToFileURL(resolve(import.meta.dirname, name)).href;
  writeFileSync(
    probe,
    `import { readCommitDiff } from ${JSON.stringify(here('merge-resolution.ts'))};
import { touchedBy } from ${JSON.stringify(here('changes.ts'))};
console.log(JSON.stringify([...touchedBy(readCommitDiff(true)).rules].sort()));
`,
  );
  const out = execFileSync('bun', [probe], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, TYPESHADE_DOCS_ROOT: root },
  });
  return JSON.parse(out.trim().split('\n').pop()!);
}

describe.each(['merge', 'diff3'] as const)('a merge resolution, conflict style %s', (style) => {
  it('is charged nothing when the resolver keeps both sides', () => {
    const root = conflictedMerge(style);
    expect(chargedRules(root, design([BRANCH_RULE, '', MAIN_RULE, '']))).toEqual([]);
  });

  it('is charged nothing when the resolver keeps both sides in the other order', () => {
    const root = conflictedMerge(style);
    expect(chargedRules(root, design([MAIN_RULE, '', BRANCH_RULE, '']))).toEqual([]);
  });

  it('is charged nothing when the resolver takes the branch side', () => {
    const root = conflictedMerge(style);
    expect(chargedRules(root, design([BRANCH_RULE, '']))).toEqual([]);
  });

  it('is charged nothing when the resolver takes the other side', () => {
    const root = conflictedMerge(style);
    expect(chargedRules(root, design([MAIN_RULE, '']))).toEqual([]);
  });

  it('is still charged with a rule that neither parent changed and the resolver edits', () => {
    const root = conflictedMerge(style);
    expect(chargedRules(root, design([BRANCH_RULE, '', MAIN_RULE, ''], 'three, edited.'))).toEqual([
      '2.1',
    ]);
  });

  it('is still charged with a conflicted rule that the resolver words anew', () => {
    const root = conflictedMerge(style);
    const reworded = '**Rule 1.3.** a third wording.';
    expect(chargedRules(root, design([reworded, '', MAIN_RULE, '']))).toEqual(['1.3']);
  });
});

describe('settleConflicts', () => {
  it('drops the marker lines and the ancestor section, and keeps the sides the resolution has', () => {
    const marked = [
      'a',
      '<<<<<<< HEAD',
      'x',
      '||||||| base',
      'old',
      '=======',
      'y',
      '>>>>>>> main',
      'b',
    ];
    expect(settleConflicts(marked.join('\n'), 'a\nx\nb').split('\n')).toEqual(['a', 'x', 'b']);
    expect(settleConflicts(marked.join('\n'), 'a\nx\ny\nb').split('\n')).toEqual([
      'a',
      'x',
      'y',
      'b',
    ]);
  });
});
