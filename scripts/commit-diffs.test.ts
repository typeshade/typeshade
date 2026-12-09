// A merge commit is judged like an ordinary commit, against a synthetic base that holds no conflict
// marker (scripts/commit-diffs.ts). Each case builds a small repository with a real merge in
// progress, stages a resolution, and reads what `scripts/changes.ts` and the real `checkCommit`
// report.
import { afterAll, describe, expect, it } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

type Tree = Record<string, string | null>;
type Style = 'merge' | 'diff3' | 'zdiff3';
const STYLES: Style[] = ['merge', 'diff3', 'zdiff3'];

const DESIGN = 'docs/language-design.md';
const SURFACE = 'src/__api__/surface.md';
const doc = (name: string): string => `docs/${name}.md`;
const TARGET = doc('target');
const NOTES = doc('notes');
const OTHER = doc('other');

function git(root: string, ...args: string[]): string {
  return execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

function apply(root: string, tree: Tree): void {
  for (const [path, text] of Object.entries(tree)) {
    const file = join(root, path);
    if (text === null) rmSync(file, { force: true });
    else {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, text);
    }
  }
}

function repository(style: Style): string {
  const dir = mkdtempSync(join(tmpdir(), 'typeshade commit diffs '));
  dirs.push(dir);
  const root = join(dir, 'repository');
  mkdirSync(root, { recursive: true });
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
  return root;
}

function commitAll(root: string, tree: Tree, message: string): void {
  apply(root, tree);
  git(root, 'add', '-A');
  git(root, 'commit', '--quiet', '--allow-empty', '-m', message);
}

function tryGit(root: string, ...args: string[]): void {
  try {
    git(root, ...args);
  } catch {
    /* A conflicting merge exits 1; MERGE_HEAD stays. */
  }
}

/** HEAD is `topic`; the merge of `main` is in progress and the index holds its conflicts. */
function mergeInProgress(
  base: Tree,
  topic: Tree,
  main: Tree,
  style: Style = 'merge',
  unrelated = false,
): string {
  const root = repository(style);
  commitAll(root, unrelated ? main : base, 'base');
  if (unrelated) {
    git(root, 'checkout', '--quiet', '--orphan', 'topic');
    git(root, 'rm', '-rf', '--quiet', '.');
    commitAll(root, topic, 'topic');
    tryGit(root, 'merge', '--no-commit', '--allow-unrelated-histories', 'main');
    return root;
  }
  git(root, 'checkout', '--quiet', '-b', 'topic');
  commitAll(root, topic, 'topic');
  git(root, 'checkout', '--quiet', 'main');
  commitAll(root, main, 'main');
  git(root, 'checkout', '--quiet', 'topic');
  tryGit(root, 'merge', '--no-commit', '--no-ff', 'main');
  return root;
}

function stage(root: string, resolution: Tree): void {
  apply(root, resolution);
  git(root, 'add', '-A');
}

const here = (name: string): string => pathToFileURL(resolve(import.meta.dirname, name)).href;

function probe(
  root: string,
  source: string,
  env: NodeJS.ProcessEnv = {},
): { status: number | null; out: string; err: string } {
  const file = join(root, '..', 'probe.ts');
  writeFileSync(file, source);
  const run = spawnSync('bun', [file], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, TYPESHADE_DOCS_ROOT: root, ...env },
  });
  return { status: run.status, out: run.stdout, err: run.stderr };
}

interface Charged {
  rules: string[];
  exports: string[];
  exportsRemoved: string[];
}

function charged(root: string, env: NodeJS.ProcessEnv = {}): Charged {
  const run = probe(
    root,
    `import { readCommitDiff } from ${JSON.stringify(here('commit-diffs.ts'))};
import { touchedBy } from ${JSON.stringify(here('changes.ts'))};
const t = touchedBy(readCommitDiff(true));
const sorted = (s: ReadonlySet<unknown>) => [...s].sort();
console.log(JSON.stringify({ rules: sorted(t.rules), exports: sorted(t.exports), exportsRemoved: sorted(t.exportsRemoved) }));
`,
    env,
  );
  expect(run.err).toBe('');
  return JSON.parse(run.out.trim().split('\n').pop()!);
}

function impacts(root: string): { severity: string; subject: string }[] {
  const run = probe(
    root,
    `import { readCommitDiff } from ${JSON.stringify(here('commit-diffs.ts'))};
import { impactOf } from ${JSON.stringify(here('doc-impact.ts'))};
console.log(JSON.stringify(impactOf(readCommitDiff(true)).map((i) => ({ severity: i.severity, subject: i.subject }))));
`,
  );
  expect(run.err).toBe('');
  return JSON.parse(run.out.trim().split('\n').pop()!);
}

function checkCommitOf(
  root: string,
  message: string,
  phase: 'files' | 'message' = 'message',
): { status: number | null; err: string } {
  const run = probe(
    root,
    `import { readCommitDiff } from ${JSON.stringify(here('commit-diffs.ts'))};
import { checkCommit } from ${JSON.stringify(here('doc-impact.ts'))};
process.exitCode = await checkCommit(readCommitDiff(true), ${JSON.stringify(message)}, ${JSON.stringify(phase)});
`,
  );
  return { status: run.status, err: run.err };
}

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
const both = (...rules: string[]): string[] => rules.flatMap((r) => [r, '']);

type Variant = 'add' | 'reword' | 'bullets' | 'two-rules';

const SIDES: Record<Variant, [string, string]> = {
  add: [BRANCH_RULE, MAIN_RULE],
  reword: ['**Rule 1.2.** two, branch.', '**Rule 1.2.** two, main.'],
  bullets: ['**Rule 1.2.** two, ours.\n- See §8.', '**Rule 1.2.** two, theirs.\n- See §9.'],
  'two-rules': [
    '**Rule 1.2.** two, ours.\n\n**Rule 1.3.** three, ours.',
    '**Rule 1.2.** two, theirs.\n\n**Rule 1.3.** three, theirs.',
  ],
};

function designMerge(style: Style, variant: Variant = 'add', eol = '\n'): string {
  const shaped = (rule: string): string =>
    variant === 'add' ? design({ middle: [rule, ''], eol }) : design({ rule12: rule, eol });
  const base =
    variant === 'two-rules'
      ? design({ rule12: '**Rule 1.2.** two.\n\n**Rule 1.3.** three.', eol })
      : design({ eol });
  const [ours, theirs] = SIDES[variant];
  return mergeInProgress(
    { [DESIGN]: base },
    { [DESIGN]: shaped(ours) },
    { [DESIGN]: shaped(theirs) },
    style,
  );
}

describe.each(STYLES)('a merge resolution of a rule document, conflict style %s', (style) => {
  const rulesOf = (root: string, shape: Shape | string): string[] => {
    stage(root, { [DESIGN]: typeof shape === 'string' ? shape : design(shape) });
    return charged(root).rules;
  };

  it('is charged nothing when the resolver keeps both sides', () => {
    const root = designMerge(style);
    expect(rulesOf(root, { middle: both(BRANCH_RULE, MAIN_RULE) })).toEqual([]);
  });

  it('is charged nothing when the resolver keeps both sides in the other order', () => {
    const root = designMerge(style);
    expect(rulesOf(root, { middle: both(MAIN_RULE, BRANCH_RULE) })).toEqual([]);
  });

  it('is charged nothing when the resolver takes the branch side', () => {
    const root = designMerge(style);
    expect(rulesOf(root, { middle: both(BRANCH_RULE) })).toEqual([]);
  });

  it('is charged nothing when the resolver takes the other side', () => {
    const root = designMerge(style);
    expect(rulesOf(root, { middle: both(MAIN_RULE) })).toEqual([]);
  });

  it('is charged nothing when the resolver takes one rewording of a rule both reworded', () => {
    const root = designMerge(style, 'reword');
    expect(rulesOf(root, { rule12: '**Rule 1.2.** two, main.' })).toEqual([]);
  });

  it('is charged with a rule that neither parent changed and the resolver edits', () => {
    const root = designMerge(style);
    const middle = both(BRANCH_RULE, MAIN_RULE);
    expect(rulesOf(root, { middle, last: 'three, edited.' })).toContain('2.1');
  });

  it('is charged with a conflicted rule that the resolver words anew', () => {
    const root = designMerge(style);
    const middle = both('**Rule 1.3.** a third wording.', MAIN_RULE);
    expect(rulesOf(root, { middle })).toEqual(['1.3']);
  });

  it('is charged with a copy of a parent line that the resolver adds outside the regions', () => {
    const root = designMerge(style);
    const middle = both(BRANCH_RULE, MAIN_RULE);
    expect(rulesOf(root, { middle, tail: ['- See §9.', '- `i32` is refused.'] })).toContain('2.1');
  });

  it('is charged with a parent line that the resolver removes outside the regions', () => {
    const root = designMerge(style);
    expect(rulesOf(root, { middle: both(BRANCH_RULE, MAIN_RULE), tail: [] })).toContain('2.1');
  });

  it('is charged with a content line that starts with two plus signs', () => {
    const root = designMerge(style);
    const middle = both(BRANCH_RULE, MAIN_RULE);
    expect(rulesOf(root, { middle, tail: ['- See §9.', '++ not a header'] })).toContain('2.1');
  });

  it('is charged with a parent line that the resolver copies right above a region', () => {
    const root = designMerge(style);
    const rule12 = '**Rule 1.2.** two.\n\n- See §9.';
    expect(rulesOf(root, { rule12, middle: both(BRANCH_RULE, MAIN_RULE) })).toContain('1.2');
  });

  it('is charged with a rule that both parents reworded and the resolver deletes', () => {
    const root = designMerge(style, 'reword');
    expect(rulesOf(root, { rule12: null })).toEqual(['1.2']);
  });

  it('is charged with a rule deleted when its sides differ in every line', () => {
    const root = designMerge(style, 'bullets');
    expect(rulesOf(root, { rule12: null })).toEqual(['1.2']);
  });

  it('is charged with a rule of a two-rule hunk that the resolver drops', () => {
    const root = designMerge(style, 'two-rules');
    expect(rulesOf(root, { rule12: '**Rule 1.2.** two, ours.' })).toEqual(['1.3']);
  });

  it('is charged with the rule of an add-add hunk that the resolver drops with both sides', () => {
    const root = designMerge(style);
    expect(rulesOf(root, {})).toEqual(['1.3']);
  });

  it('is charged nothing for a both-sides resolution of a CRLF file', () => {
    const root = designMerge(style, 'add', '\r\n');
    const middle = [BRANCH_RULE, '', MAIN_RULE, ''];
    expect(rulesOf(root, design({ middle, eol: '\r\n' }))).toEqual([]);
  });
});

const exportList = (names: string[]): string =>
  `## \`.\` — 5 exports\n\n\`\`\`\n${names.join('\n')}\n\`\`\`\n`;

describe.each(STYLES)('a merge resolution of the API surface, conflict style %s', (style) => {
  const surface = (names: string[]): Tree => ({ [SURFACE]: exportList(names) });
  const merged = (): string =>
    mergeInProgress(
      surface(['alpha', 'beta', 'delta', 'gamma', 'omega']),
      surface(['alpha', 'betaO', 'delta', 'gammaO', 'omega']),
      surface(['alpha', 'betaT', 'delta', 'gammaT', 'omega']),
      style,
    );

  it('is charged with an export that both sides share and the resolver drops', () => {
    const root = merged();
    stage(root, surface(['alpha', 'betaO', 'betaT', 'gammaO', 'gammaT', 'omega']));
    expect(charged(root).exportsRemoved).toEqual(['delta']);
  });

  it('is charged nothing when the resolver keeps both sides and the shared export', () => {
    const root = merged();
    stage(root, surface(['alpha', 'betaO', 'betaT', 'delta', 'gammaO', 'gammaT', 'omega']));
    expect(charged(root)).toEqual({ rules: [], exports: [], exportsRemoved: [] });
  });

  it('is charged with an export that neither parent has', () => {
    const root = merged();
    stage(root, surface(['alpha', 'betaO', 'betaT', 'delta', 'epsilon', 'gammaO', 'omega']));
    expect(charged(root).exports).toEqual(['epsilon']);
  });
});

describe('a merge resolution of a file that one parent deleted', () => {
  const trees = (): [Tree, Tree, Tree] => [
    { [DESIGN]: design() },
    { [DESIGN]: design({ rule12: '**Rule 1.2.** two, ours.' }) },
    { [DESIGN]: null },
  ];

  it('is charged nothing when the resolver settles it by the deletion', () => {
    const root = mergeInProgress(...trees());
    stage(root, { [DESIGN]: null });
    expect(charged(root).rules).toEqual([]);
  });

  it('is charged nothing when the resolver keeps the file as the branch has it', () => {
    const root = mergeInProgress(...trees());
    stage(root, { [DESIGN]: design({ rule12: '**Rule 1.2.** two, ours.' }) });
    expect(charged(root).rules).toEqual([]);
  });

  it('is charged with a rule that the resolver edits in the kept file', () => {
    const root = mergeInProgress(...trees());
    stage(root, { [DESIGN]: design({ rule12: '**Rule 1.2.** two, edited.' }) });
    expect(charged(root).rules).toEqual(['1.2']);
  });
});

describe('a merge of histories with no merge base', () => {
  const unrelated = (): string =>
    mergeInProgress(
      {},
      { [DESIGN]: design({ middle: both(BRANCH_RULE) }) },
      { [DESIGN]: design() },
      'merge',
      true,
    );

  it('is charged nothing when the resolver takes the branch file', () => {
    const root = unrelated();
    stage(root, { [DESIGN]: design({ middle: both(BRANCH_RULE) }) });
    expect(charged(root).rules).toEqual([]);
  });

  it('is charged with a rule that neither parent has in that form', () => {
    const root = unrelated();
    stage(root, { [DESIGN]: design({ middle: both(BRANCH_RULE), last: 'three, edited.' }) });
    expect(charged(root).rules).toEqual(['2.1']);
  });
});

describe('an octopus merge', () => {
  it('is judged against HEAD alone, as before', () => {
    const root = repository('merge');
    commitAll(root, { [DESIGN]: design() }, 'base');
    for (const [name, shape] of [
      ['a', { middle: both(BRANCH_RULE) }],
      ['b', { last: 'three, edited.' }],
    ] as const) {
      git(root, 'checkout', '--quiet', '-b', name, 'main');
      commitAll(root, { [DESIGN]: design(shape) }, name);
    }
    git(root, 'checkout', '--quiet', 'main');
    git(root, 'merge', '--no-commit', '--no-ff', 'a', 'b');
    expect(charged(root).rules).toEqual(['1.3', '2.1']);
  });
});

describe('a merge, through checkCommit', () => {
  const ifBlock = (value: string): string =>
    `// LINT.IfChange(value)\nexport const v = ${value};\n// LINT.ThenChange(${TARGET})\n`;
  const ifTree = (value: string): Tree => ({ 'src/block.ts': ifBlock(value) });
  const baseTree: Tree = { ...ifTree('1'), [TARGET]: '# target\n' };

  const abTree = (value: string): Tree => ({ 'src/a.ts': `export const x = ${value};\n` });
  const impactBase: Tree = { ...abTree('1'), [NOTES]: 'See `src/a.ts` for x.\n' };

  const designRoot = (): string =>
    mergeInProgress(
      { [DESIGN]: design() },
      { [DESIGN]: design({ middle: both(BRANCH_RULE) }) },
      { [DESIGN]: design({ middle: both(MAIN_RULE) }) },
    );

  it('reports a rule that the resolver edits beyond both parents (change proposal)', () => {
    const root = designRoot();
    stage(root, { [DESIGN]: design({ middle: both(BRANCH_RULE, MAIN_RULE), last: 'edited.' }) });
    const run = checkCommitOf(root, 'Merge main\n');
    expect(run.status).toBe(2);
    expect(run.err).toContain('needs a proposal');
  });

  it('reports nothing for a resolution that keeps both sides (change proposal)', () => {
    const root = designRoot();
    stage(root, { [DESIGN]: design({ middle: both(BRANCH_RULE, MAIN_RULE) }) });
    expect(checkCommitOf(root, 'Merge main\n').status).toBe(0);
  });

  it('reports an IfChange block that the resolver edits beyond both parents', () => {
    const root = mergeInProgress(baseTree, ifTree('2'), ifTree('3'));
    stage(root, ifTree('4'));
    const run = checkCommitOf(root, 'Merge main\n');
    expect(run.status).toBe(2);
    expect(run.err).toContain('LINT.IfChange blocks');
  });

  it('reports no IfChange block that the resolver takes from one parent', () => {
    const root = mergeInProgress(baseTree, ifTree('2'), ifTree('3'));
    stage(root, ifTree('2'));
    expect(checkCommitOf(root, 'Merge main\n').status).toBe(0);
  });

  it('reports no IfChange block that only the other parent changed', () => {
    const root = mergeInProgress(baseTree, { [OTHER]: '# other\n' }, ifTree('3'));
    expect(git(root, 'status', '--short')).toContain('block.ts');
    expect(checkCommitOf(root, 'Merge main\n').status).toBe(0);
  });

  it('reports a review item for a file that the resolver edits beyond both parents', () => {
    const root = mergeInProgress(impactBase, abTree('2'), abTree('3'));
    stage(root, abTree('4'));
    const run = checkCommitOf(root, 'Merge main\n');
    expect(run.status).toBe(2);
    expect(run.err).toContain('Docs-Impact');
  });

  it('reports no review item for a file that the resolver takes from one parent', () => {
    const root = mergeInProgress(impactBase, abTree('2'), abTree('3'));
    stage(root, abTree('3'));
    expect(checkCommitOf(root, 'Merge main\n').status).toBe(0);
  });

  it('reports no review item for a file that only the other parent changed', () => {
    const root = mergeInProgress(impactBase, { [OTHER]: '# other\n' }, abTree('3'));
    expect(checkCommitOf(root, 'Merge main\n').status).toBe(0);
  });

  it('reports a commit that is not a merge as before (the fixtures are not vacuous)', () => {
    const root = repository('merge');
    commitAll(root, { ...impactBase, ...baseTree }, 'base');
    stage(root, abTree('2'));
    expect(checkCommitOf(root, 'Edit a\n').status).toBe(2);
    git(root, 'reset', '--hard', '--quiet');
    stage(root, ifTree('2'));
    expect(checkCommitOf(root, 'Edit block\n').status).toBe(2);
  });

  it('reports no block of a file whose name is not ASCII that the resolver takes from a parent', () => {
    const name = doc('dëgn');
    const block = (value: string): string =>
      `<!-- LINT.IfChange(v) -->\n${value}\n<!-- LINT.ThenChange(${TARGET}) -->\n`;
    const root = mergeInProgress(
      { [name]: block('1'), [TARGET]: '# target\n' },
      { [name]: block('2') },
      { [name]: block('3') },
    );
    stage(root, { [name]: block('2') });
    expect(checkCommitOf(root, 'Merge main\n').status).toBe(0);
  });
});

describe.each(STYLES)('a merge of a file with two conflict hunks, conflict style %s', (style) => {
  const two = (rule12: string, last: string): Tree => ({
    [DESIGN]: design({ rule12, last }),
  });
  const merged = (): string =>
    mergeInProgress(
      two('**Rule 1.2.** two.', 'three.'),
      two('**Rule 1.2.** two, ours.', 'three, ours.'),
      two('**Rule 1.2.** two, theirs.', 'three, theirs.'),
      style,
    );
  const rules = (root: string, rule12: string, last: string): string[] => {
    stage(root, two(rule12, last));
    return charged(root).rules;
  };

  it('is charged nothing when the hunks are resolved differently', () => {
    expect(rules(merged(), '**Rule 1.2.** two, ours.', 'three, theirs.')).toEqual([]);
    expect(rules(merged(), '**Rule 1.2.** two, theirs.', 'three, ours.')).toEqual([]);
  });

  it('is charged with the hunk where the resolver writes new text', () => {
    expect(rules(merged(), '**Rule 1.2.** two, ours.', 'three, new.')).toEqual(['2.1']);
    expect(rules(merged(), '**Rule 1.2.** two, new.', 'three, theirs.')).toEqual(['1.2']);
  });

  it('is charged with new text next to a line of each side', () => {
    const rule12 = '**Rule 1.2.** two, ours.\n**Rule 1.2.** two, new.\n**Rule 1.2.** two, theirs.';
    expect(rules(merged(), rule12, 'three, ours.')).toEqual(['1.2']);
  });
});

describe.each(STYLES)('a merge, file shapes, conflict style %s', (style) => {
  const noNewline = (text: string): string => text.replace(/\n$/, '');

  it('is charged nothing for a both-sides resolution of a file with no final newline', () => {
    const root = mergeInProgress(
      { [DESIGN]: noNewline(design()) },
      { [DESIGN]: noNewline(design({ middle: both(BRANCH_RULE) })) },
      { [DESIGN]: noNewline(design({ middle: both(MAIN_RULE) })) },
      style,
    );
    stage(root, { [DESIGN]: noNewline(design({ middle: both(BRANCH_RULE, MAIN_RULE) })) });
    expect(charged(root).rules).toEqual([]);
  });

  it('is charged with an edit outside the hunks of a file with no final newline', () => {
    const root = mergeInProgress(
      { [DESIGN]: noNewline(design()) },
      { [DESIGN]: noNewline(design({ middle: both(BRANCH_RULE) })) },
      { [DESIGN]: noNewline(design({ middle: both(MAIN_RULE) })) },
      style,
    );
    const middle = both(BRANCH_RULE, MAIN_RULE);
    stage(root, { [DESIGN]: noNewline(design({ middle, last: 'edited.' })) });
    expect(charged(root).rules).toContain('2.1');
  });
});

describe('a clean merge, through checkCommit', () => {
  const MERGE_MESSAGE = "Merge branch 'main'\n";
  const ifBlock = (value: string, above: string[] = []): string =>
    `${above.join('\n')}${above.length ? '\n' : ''}// LINT.IfChange(value)\nexport const v = ${value};\nexport const w = 1;\n// LINT.ThenChange(${TARGET})\n`;

  it('refuses a resolver who deletes a line of an IfChange block that main moved down', () => {
    const base: Tree = {
      'src/block.ts': ifBlock('1'),
      [TARGET]: '# target\n',
      'src/other.ts': '1\n',
    };
    const root = mergeInProgress(
      base,
      { 'src/other.ts': '2\n' },
      { 'src/block.ts': ifBlock('1', ['// 1', '// 2', '// 3']) },
    );
    expect(checkCommitOf(root, MERGE_MESSAGE).status).toBe(0);
    stage(root, {
      'src/block.ts': ifBlock('1', ['// 1', '// 2', '// 3']).replace('export const w = 1;\n', ''),
    });
    const run = checkCommitOf(root, MERGE_MESSAGE);
    expect(run.status).toBe(2);
    expect(run.err).toContain('LINT.IfChange blocks');
  });

  it('refuses a block that the resolver rewrites when only main changed the target', () => {
    const base: Tree = {
      'src/block.ts': ifBlock('1'),
      [TARGET]: '# target\n',
      'src/other.ts': '1\n',
    };
    const root = mergeInProgress(
      base,
      { 'src/other.ts': '2\n' },
      { [TARGET]: '# target, changed\n' },
    );
    expect(checkCommitOf(root, MERGE_MESSAGE).status).toBe(0);
    stage(root, { 'src/block.ts': ifBlock('9') });
    const run = checkCommitOf(root, MERGE_MESSAGE);
    expect(run.status).toBe(2);
    expect(run.err).toContain('LINT.IfChange blocks');
  });

  it('refuses a resolver who deletes an export that both parents declare and prose names', () => {
    const source = (text: string): string => `export const fooBarBaz = 1;\n${text}`;
    const base: Tree = {
      'src/lib.ts': source('// a\n'),
      [NOTES]: 'The `fooBarBaz` value, version 1.\n',
    };
    const root = mergeInProgress(
      base,
      { 'src/lib.ts': source('// b\n') },
      { [NOTES]: 'The `fooBarBaz` value, version 2.\n' },
    );
    expect(impacts(root)).toEqual([]);
    stage(root, { 'src/lib.ts': '// b\n' });
    const items = impacts(root).filter((i) => i.severity === 'must-fix');
    expect(items.map((i) => i.subject).join('\n')).toContain('fooBarBaz');
  });

  it('passes a clean merge where both sides edit different lines of a file that prose names', () => {
    const lines = (a: string, b: string): string =>
      `export const a = ${a};\n\n\n\nexport const b = ${b};\n`;
    const base: Tree = { 'src/a.ts': lines('1', '1'), [NOTES]: 'See `src/a.ts` for a and b.\n' };
    const root = mergeInProgress(
      base,
      { 'src/a.ts': lines('2', '1') },
      { 'src/a.ts': lines('1', '2') },
    );
    expect(git(root, 'status', '--short')).not.toContain('UU');
    expect(checkCommitOf(root, MERGE_MESSAGE).status).toBe(0);
    expect(impacts(root)).toEqual([]);
  });

  it('passes a clean merge where both sides edit different bullets of a rule', () => {
    const rule = (a: string, b: string): string =>
      design({ rule11Tail: [`- ${a}`, '- x', '- y', '- z', `- ${b}`] });
    const root = mergeInProgress(
      { [DESIGN]: rule('one', 'two') },
      { [DESIGN]: rule('ONE', 'two') },
      { [DESIGN]: rule('one', 'TWO') },
    );
    expect(git(root, 'status', '--short')).not.toContain('UU');
    expect(checkCommitOf(root, MERGE_MESSAGE).status).toBe(0);
    expect(charged(root).rules).toEqual([]);
  });

  it('passes a conflict hunk above an IfChange block whose sides differ in length', () => {
    const base: Tree = { 'src/block.ts': ifBlock('1', ['// head']), [TARGET]: '# target\n' };
    const root = mergeInProgress(
      base,
      { 'src/block.ts': ifBlock('1', ['// head', '// ours']) },
      { 'src/block.ts': ifBlock('1', ['// head', '// theirs 1', '// theirs 2', '// theirs 3']) },
    );
    stage(root, {
      'src/block.ts': ifBlock('1', [
        '// head',
        '// ours',
        '// theirs 1',
        '// theirs 2',
        '// theirs 3',
      ]),
    });
    expect(checkCommitOf(root, MERGE_MESSAGE).status).toBe(0);
  });

  it('refuses an edit of the block under a conflict hunk of different lengths', () => {
    const base: Tree = { 'src/block.ts': ifBlock('1', ['// head']), [TARGET]: '# target\n' };
    const root = mergeInProgress(
      base,
      { 'src/block.ts': ifBlock('1', ['// head', '// ours']) },
      { 'src/block.ts': ifBlock('1', ['// head', '// theirs 1', '// theirs 2', '// theirs 3']) },
    );
    stage(root, { 'src/block.ts': ifBlock('7', ['// head', '// ours', '// theirs 1']) });
    const run = checkCommitOf(root, MERGE_MESSAGE);
    expect(run.status).toBe(2);
    expect(run.err).toContain('LINT.IfChange blocks');
  });

  it('passes a merge where one side renamed a file that the other edited', () => {
    const body = (n: string): string => `line one\nline two\nline three\nvalue ${n}\n`;
    const old = doc('old');
    const renamed = doc('renamed');
    const root = mergeInProgress(
      { [old]: body('1'), [NOTES]: 'See `src/x.ts`.\n' },
      { [old]: null, [renamed]: body('1') },
      { [old]: body('2') },
    );
    expect(git(root, 'status', '--short')).not.toContain('UU');
    expect(checkCommitOf(root, MERGE_MESSAGE).status).toBe(0);
  });

  it('judges a commit that is not a merge as before', () => {
    const root = repository('merge');
    commitAll(root, { [DESIGN]: design() }, 'base');
    stage(root, { [DESIGN]: design({ last: 'edited.' }) });
    expect(checkCommitOf(root, 'Edit\n').status).toBe(2);
  });
});

describe.each(STYLES)(
  'a merge with duplicated or blank lines in an IfChange block, %s',
  (style) => {
    const FILE = 'src/block.ts';
    const blockFile = (lines: string[]): Tree => ({
      [FILE]: `// LINT.IfChange(v)\n${lines.join('\n')}\n// LINT.ThenChange(${TARGET})\n`,
      [TARGET]: '# target\n',
    });
    const merged = (base: string, topic: string, main: string): string =>
      mergeInProgress(
        blockFile(base.split(' ')),
        blockFile(topic.split(' ')),
        blockFile(main.split(' ')),
        style,
      );
    const verdict = (root: string, resolution: string): number | null => {
      stage(root, { [FILE]: blockFile(resolution.split(' '))[FILE]! });
      return checkCommitOf(root, "Merge branch 'main'\n").status;
    };

    it('refuses a deleted copy of a kept line, and passes the side taken whole', () => {
      const root = merged('x } } b', 'o1 o2 } } b', 't } } b');
      expect(verdict(root, 't } } b')).toBe(0);
      expect(verdict(root, 't } b')).toBe(2);
    });

    it('refuses an added copy of a kept line, and passes the side taken whole', () => {
      const root = merged('x } b', 'o } b', 't1 t2 } b');
      expect(verdict(root, 't1 t2 } b')).toBe(0);
      expect(verdict(root, 't1 t2 } } b')).toBe(2);
    });

    it('refuses a blank line that the resolver adds, and one that it deletes', () => {
      const base = ['a', 'x', '', 'b'];
      const root = mergeInProgress(
        blockFile(base),
        blockFile(['a', 'o', '', 'b']),
        blockFile(['a', 't', '', 'b']),
        style,
      );
      const take = (lines: string[]): number | null => {
        stage(root, { [FILE]: blockFile(lines)[FILE]! });
        return checkCommitOf(root, "Merge branch 'main'\n").status;
      };
      expect(take(['a', 't', '', 'b'])).toBe(0);
      expect(take(['a', 't', '', '', 'b'])).toBe(2);
      expect(take(['a', 't', 'b'])).toBe(2);
    });
  },
);

describe('a merge, with a Git whose merge-tree is unusable', () => {
  it('is judged against HEAD alone, so the text of the other parent is charged', () => {
    const root = mergeInProgress(
      { [DESIGN]: design() },
      { [DESIGN]: design({ middle: both(BRANCH_RULE) }) },
      { [DESIGN]: design({ middle: both(MAIN_RULE) }) },
    );
    stage(root, { [DESIGN]: design({ middle: both(BRANCH_RULE, MAIN_RULE) }) });
    expect(charged(root).rules).toEqual([]);
    const bin = join(root, '..', 'stub-bin');
    mkdirSync(bin);
    const real = execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
    const stub = join(bin, 'git');
    writeFileSync(
      stub,
      `#!/bin/sh\nif [ "$1" = "merge-tree" ]; then echo "usage: git merge-tree" >&2; exit 129; fi\nexec ${real} "$@"\n`,
      { mode: 0o755 },
    );
    const stubbed = charged(root, { PATH: `${bin}:${process.env.PATH}` });
    expect(stubbed.rules).toContain('1.4');
  });
});
