// A commit that is not a merge is read as before, except where the diff parser misread a content
// line: an added line `++ x` shows as `+++ x` in a diff, and a removed line `-- x` as `--- x`.
import { afterAll, expect, it } from 'bun:test';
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

function mentionedFiles(files: Record<string, string>, path: string, bareName = true): string[] {
  const dir = mkdtempSync(join(tmpdir(), 'typeshade file mentions '));
  dirs.push(dir);
  const root = join(dir, 'repository');
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(root, name, '..'), { recursive: true });
    writeFileSync(join(root, name), text);
  }
  git(root, 'init', '--quiet', '--initial-branch=main');
  git(root, 'add', '.');
  const probe = join(dir, 'probe.ts');
  const here = pathToFileURL(resolve(import.meta.dirname, 'doc-impact.ts')).href;
  writeFileSync(
    probe,
    `import { fileMentions } from ${JSON.stringify(here)};
console.log(JSON.stringify(fileMentions(${JSON.stringify(path)}, ${bareName}).map((m) => m.file + ':' + m.line)));
`,
  );
  const out = execFileSync('bun', [probe], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, TYPESHADE_DOCS_ROOT: root },
  });
  return JSON.parse(out.trim().split('\n').pop()!);
}

const RUN_DOCS = {
  'src/cli/run.ts': 'export {};\n',
  'scratch/ocean/run.ts': 'export {};\n',
  'AGENTS.md': 'The entry is `src/cli/run.ts`.\n',
  'src/cli/AGENTS.md': 'The loop is in `run.ts`.\n',
};

it('names the documents of src/cli/run.ts for a change to that file', () => {
  expect(mentionedFiles(RUN_DOCS, 'src/cli/run.ts').sort()).toEqual([
    'AGENTS.md:1',
    'src/cli/AGENTS.md:1',
  ]);
});

it('names no document of src/cli/run.ts for a change to scratch/ocean/run.ts', () => {
  expect(mentionedFiles(RUN_DOCS, 'scratch/ocean/run.ts')).toEqual([]);
});

it('names no document for a bare base name when that name does not single out the file', () => {
  expect(mentionedFiles(RUN_DOCS, 'src/cli/run.ts', false)).toEqual(['AGENTS.md:1']);
});

it('names a document that writes the path of a file under scratch/', () => {
  const files = { ...RUN_DOCS, 'docs/roadmap.md': 'See `scratch/ocean/run.ts`.\n' };
  expect(mentionedFiles(files, 'scratch/ocean/run.ts')).toEqual(['docs/roadmap.md:1']);
});
