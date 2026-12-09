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

interface Shape {
  rule11Tail?: string[];
  middle?: string[];
  rule12?: string | null;
  last?: string;
  tail?: string[];
  eol?: string;
}

const design = ({
  rule11Tail = ['- See §9.', '- `i32` is refused.'],
  middle = [],
  rule12 = '**Rule 1.2.** two.',
  last = 'three.',
  tail = ['- See §9.'],
  eol = '\n',
}: Shape = {}): string =>
  [
    '## 1. Intro',
    '',
    '**Rule 1.1.** one.',
    ...rule11Tail,
    '',
    ...(rule12 === null ? [] : [rule12, '']),
    ...middle,
    '## 2. Next',
    '',
    `**Rule 2.1.** ${last}`,
    ...tail,
    '',
  ].join(eol);

const BRANCH_RULE = '**Rule 1.3.** branch rule.';
const MAIN_RULE = '**Rule 1.4.** main rule.';

function git(root: string, ...args: string[]): string {
  return execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

type Variant = 'add' | 'reword' | 'bullets' | 'two-rules';

const TOPIC: Record<Variant, string> = {
  add: BRANCH_RULE,
  reword: '**Rule 1.2.** two, branch.',
  bullets: '**Rule 1.2.** two, ours.\n- See §8.',
  'two-rules': '**Rule 1.2.** two, ours.|**Rule 1.3.** three, ours.',
};
const MAIN: Record<Variant, string> = {
  add: MAIN_RULE,
  reword: '**Rule 1.2.** two, main.',
  bullets: '**Rule 1.2.** two, theirs.\n- See §9.',
  'two-rules': '**Rule 1.2.** two, theirs.|**Rule 1.3.** three, theirs.',
};

function conflictedMerge(style: 'merge' | 'diff3', variant: Variant = 'add', eol = '\n'): string {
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
  const side = (rule: string): string => {
    if (variant === 'add') return design({ middle: [rule, ''], eol });
    if (variant === 'reword') return design({ rule12: rule, eol });
    if (variant === 'bullets') return design({ rule12: rule, eol });
    return design({ rule12: `${rule.split('|')[0]}\n\n${rule.split('|')[1]}`, eol });
  };
  write(
    variant === 'two-rules'
      ? design({ rule12: `**Rule 1.2.** two.\n\n${'**Rule 1.3.** three.'}`, eol })
      : design({ eol }),
  );
  git(root, 'add', '.');
  git(root, 'commit', '--quiet', '-m', 'base');
  git(root, 'checkout', '--quiet', '-b', 'topic');
  write(side(TOPIC[variant]));
  git(root, 'commit', '--quiet', '-am', 'topic');
  git(root, 'checkout', '--quiet', 'main');
  write(side(MAIN[variant]));
  git(root, 'commit', '--quiet', '-am', 'main');
  git(root, 'checkout', '--quiet', 'topic');
  try {
    git(root, 'merge', '--no-commit', '--no-ff', 'main');
  } catch {
    /* The merge conflicts; MERGE_HEAD stays. */
  }
  expect(git(root, 'ls-files', '--unmerged')).toContain(DESIGN);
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
  const both = (...rules: string[]): string[] => rules.flatMap((r) => [r, '']);

  it('is charged nothing when the resolver keeps both sides', () => {
    const root = conflictedMerge(style);
    expect(chargedRules(root, design({ middle: both(BRANCH_RULE, MAIN_RULE) }))).toEqual([]);
  });

  it('is charged nothing when the resolver keeps both sides in the other order', () => {
    const root = conflictedMerge(style);
    expect(chargedRules(root, design({ middle: both(MAIN_RULE, BRANCH_RULE) }))).toEqual([]);
  });

  it('is charged nothing when the resolver takes the branch side', () => {
    const root = conflictedMerge(style);
    expect(chargedRules(root, design({ middle: both(BRANCH_RULE) }))).toEqual([]);
  });

  it('is charged nothing when the resolver takes the other side', () => {
    const root = conflictedMerge(style);
    expect(chargedRules(root, design({ middle: both(MAIN_RULE) }))).toEqual([]);
  });

  it('is still charged with a rule that neither parent changed and the resolver edits', () => {
    const root = conflictedMerge(style);
    const middle = both(BRANCH_RULE, MAIN_RULE);
    expect(chargedRules(root, design({ middle, last: 'three, edited.' }))).toEqual(['2.1']);
  });

  it('is still charged with a conflicted rule that the resolver words anew', () => {
    const root = conflictedMerge(style);
    const middle = both('**Rule 1.3.** a third wording.', MAIN_RULE);
    expect(chargedRules(root, design({ middle }))).toEqual(['1.3']);
  });

  it('is charged with a copy of a parent line that the resolver adds outside the regions', () => {
    const root = conflictedMerge(style);
    const middle = both(BRANCH_RULE, MAIN_RULE);
    const tail = ['- See §9.', '- `i32` is refused.'];
    expect(chargedRules(root, design({ middle, tail }))).toEqual(['2.1']);
  });

  it('is charged with a parent line that the resolver removes outside the regions', () => {
    const root = conflictedMerge(style);
    const middle = both(BRANCH_RULE, MAIN_RULE);
    expect(chargedRules(root, design({ middle, tail: [] }))).toEqual(['2.1']);
  });

  it('is charged with a rule of an add-add region that the resolver drops with both sides', () => {
    const root = conflictedMerge(style);
    expect(chargedRules(root, design())).toEqual(['1.3']);
  });

  it('is charged with a rule that both parents reworded and the resolver deletes', () => {
    const root = conflictedMerge(style, 'reword');
    expect(chargedRules(root, design({ rule12: null }))).toEqual(['1.2']);
  });

  it('is charged with a rule that the resolver deletes when its sides share a line with another rule', () => {
    const root = conflictedMerge(style, 'bullets');
    expect(chargedRules(root, design({ rule12: null }))).toEqual(['1.2']);
  });

  it('is charged with a rule of a region that spans two rules when the resolver drops it', () => {
    const root = conflictedMerge(style, 'two-rules');
    expect(chargedRules(root, design({ rule12: '**Rule 1.2.** two, ours.' }))).toEqual(['1.3']);
  });

  it('is charged with a parent line that the resolver copies right above a region', () => {
    const root = conflictedMerge(style);
    const rule12 = '**Rule 1.2.** two.\n\n- See §9.';
    expect(chargedRules(root, design({ rule12, middle: both(BRANCH_RULE, MAIN_RULE) }))).toEqual([
      '1.2',
    ]);
  });

  it('reads a content line that starts with two plus signs as content', () => {
    const root = conflictedMerge(style);
    const middle = both(BRANCH_RULE, MAIN_RULE);
    const tail = ['- See §9.', '++ not a header'];
    expect(chargedRules(root, design({ middle, tail }))).toEqual(['2.1']);
  });

  it('is charged nothing when the resolver takes one rewording of a rule both reworded', () => {
    const root = conflictedMerge(style, 'reword');
    expect(chargedRules(root, design({ rule12: '**Rule 1.2.** two, main.' }))).toEqual([]);
  });
});

it('is charged nothing for a both-sides resolution of a CRLF file in diff3 style', () => {
  const root = conflictedMerge('diff3', 'add', '\r\n');
  const middle = [BRANCH_RULE, '', MAIN_RULE, ''];
  expect(chargedRules(root, design({ middle, eol: '\r\n' }))).toEqual([]);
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
    const settle = (resolution: string) => settleConflicts(marked.join('\n'), resolution);
    expect(settle('a\nx\nb').text.split('\n')).toEqual(['a', 'x', 'b']);
    expect(settle('a\nx\ny\nb').text.split('\n')).toEqual(['a', 'x', 'y', 'b']);
    expect(settle('a\nx\ny\nb').regions.map((r) => [r.from, r.to])).toEqual([[2, 3]]);
  });

  it('keeps the first side when the resolution keeps no line of a region with two full sides', () => {
    const marked = ['a', '<<<<<<< HEAD', 'x', '=======', 'y', '>>>>>>> main', 'b'].join('\n');
    expect(settleConflicts(marked, 'a\nz\nb').text).toBe('a\nx\nb');
  });

  it('reads a region as taken when the side that the resolution takes is empty', () => {
    const marked = ['a', '<<<<<<< HEAD', 'x', '=======', '>>>>>>> main', 'b'].join('\n');
    const settled = settleConflicts(marked, 'a\nb');
    expect(settled.text).toBe('a\nb');
    expect(settled.regions.map((r) => [r.from, r.to])).toEqual([[2, 1]]);
  });
});
