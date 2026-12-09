// A commit that is not a merge is read as before, except where the diff parser misread a content
// line: an added line `++ x` shows as `+++ x` in a diff, and a removed line `-- x` as `--- x`.
import { afterAll, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

const DESIGN = 'docs/language-design.md';

const design = (rule21: string[]): string =>
  [
    '## 1. Intro',
    '',
    '**Rule 1.1.** one.',
    '',
    '## 2. Next',
    '',
    '**Rule 2.1.** three.',
    ...rule21,
    '',
  ].join('\n');

function git(root: string, ...args: string[]): string {
  return execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

function chargedRules(before: string[], after: string[]): string[] {
  const dir = mkdtempSync(join(tmpdir(), 'typeshade read diff '));
  dirs.push(dir);
  const root = join(dir, 'repository');
  mkdirSync(join(root, 'docs'), { recursive: true });
  git(root, 'init', '--quiet', '--initial-branch=main');
  for (const [key, value] of [
    ['user.name', 'Diff fixture'],
    ['user.email', 'fixture@example.invalid'],
    ['commit.gpgsign', 'false'],
    ['core.autocrlf', 'false'],
  ] as const)
    git(root, 'config', key, value);
  writeFileSync(join(root, DESIGN), design(before));
  git(root, 'add', '.');
  git(root, 'commit', '--quiet', '-m', 'base');
  writeFileSync(join(root, DESIGN), design(after));
  git(root, 'add', DESIGN);
  const probe = join(dir, 'probe.ts');
  const here = (name: string): string => pathToFileURL(resolve(import.meta.dirname, name)).href;
  writeFileSync(
    probe,
    `import { readDiff } from ${JSON.stringify(here('doc-impact.ts'))};
import { touchedBy } from ${JSON.stringify(here('changes.ts'))};
console.log(JSON.stringify([...touchedBy(readDiff('HEAD', true)).rules].sort()));
`,
  );
  const out = execFileSync('bun', [probe], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, TYPESHADE_DOCS_ROOT: root },
  });
  return JSON.parse(out.trim().split('\n').pop()!);
}

it('charges a rule that gains a content line which starts with two plus signs', () => {
  expect(chargedRules([], ['++ not a header'])).toEqual(['2.1']);
});

it('charges a rule that loses a content line which starts with two minus signs', () => {
  expect(chargedRules(['-- not a header'], [])).toEqual(['2.1']);
});

it('charges a rule that gains an ordinary line', () => {
  expect(chargedRules([], ['- a bullet'])).toEqual(['2.1']);
});
