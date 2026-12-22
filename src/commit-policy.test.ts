import { afterAll, describe, expect, it } from 'bun:test';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const roots: string[] = [];
const checker = resolve(import.meta.dirname, '../scripts/doc-impact.ts');
const precommit = resolve(import.meta.dirname, '../scripts/precommit.ts');
const reqs = resolve(import.meta.dirname, '../scripts/reqs-sync.ts');
const hasPython = ['python3', 'python', 'py'].some(
  (py) => spawnSync(py, ['-c', 'pass'], { stdio: 'ignore' }).status === 0,
);
afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'typeshade-policy-'));
  roots.push(root);
  const env = { ...process.env, TYPESHADE_DOCS_ROOT: root };
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: root, env, encoding: 'utf8', stdio: 'pipe' });
  const write = (file: string, text: string) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  };
  git('init', '-q');
  git('config', 'user.name', 'Policy test');
  git('config', 'user.email', 'policy@example.invalid');
  git('config', 'core.hooksPath', join(root, 'no-hooks'));
  for (const file of [
    'docs/language-design.md',
    'docs/use-typeshade-surface.md',
    'src/__api__/surface.md',
    'src/compiler/ts/codes.ts',
    'src/core/diagnostics/codes.ts',
  ])
    write(file, '');
  write('package.json', '{"scripts":{}}\n');
  write('scripts/doorstop-check.py', 'raise SystemExit(0)\n');
  write('README.md', 'The implementation is `src/widget.ts`.\n');
  write('src/widget.ts', 'export const value = 1;\n');
  git('add', '.');
  execFileSync('bun', [reqs], { cwd: root, env, stdio: 'pipe' });
  git('add', '.');
  git('commit', '-qm', 'baseline');
  const check = (phase: 'files' | 'message' | 'all', message = '') =>
    spawnSync(
      'bun',
      [
        '-e',
        `import {checkCommit,readDiff} from ${JSON.stringify(pathToFileURL(checker).href)}; process.exit(await checkCommit(readDiff('HEAD',true),process.env.TEST_MESSAGE ?? '',${JSON.stringify(phase)}));`,
      ],
      { cwd: root, env: { ...env, TEST_MESSAGE: message }, encoding: 'utf8' },
    );
  // The snapshot path of the hooks, which reads MERGE_HEAD, over this repository's index.
  const hook = (message: string) => {
    const file = join(root, '.git', 'MSG');
    writeFileSync(file, message);
    return spawnSync('bun', [precommit, '--snapshot', '--message-only', '--message-file', file], {
      cwd: root,
      env: { ...env, TYPESHADE_COMMIT_SNAPSHOT: '1' },
      encoding: 'utf8',
    });
  };
  // The Claude preflight: Claude Code runs it with the command of a Bash call before the call.
  const preflight = (command: string) =>
    spawnSync('bun', [checker, '--hook'], {
      cwd: root,
      env,
      input: JSON.stringify({ tool_input: { command } }),
      encoding: 'utf8',
    });
  // The preflight runs the file checks too, and they need the derived reqs/ to be in step.
  const sync = () => execFileSync('bun', [reqs], { cwd: root, env, stdio: 'pipe' });
  return { root, git, write, check, hook, preflight, sync };
}

describe('shared commit policy', () => {
  it('defers review trailers to the actual message without suppressing file checks', () => {
    const f = fixture();
    f.write('src/widget.ts', 'export const value = 2;\n');
    f.git('add', '.');
    expect(f.check('files').status).toBe(0);
    const refused = f.check('message', 'change widget');
    expect(refused.status).toBe(2);
    expect(refused.stderr).toContain('Docs-Impact:');
    expect(
      f.check('all', 'Change: none, internal\nDocs-Impact: reviewed, widget contract unchanged')
        .status,
    ).toBe(0);
    f.write('README.md', 'See `src/missing-file.ts`.\n');
    f.git('add', '.');
    const broken = f.check('files');
    expect(broken.status).toBe(2);
    expect(broken.stderr).toContain('missing-file.ts');
  });

  it('checks pending IfChange waivers in commit-msg', () => {
    const f = fixture();
    f.write('a.ts', '// LINT.IfChange(value)\nconst a = 1;\n// LINT.ThenChange(b.ts:value)\n');
    f.write('b.ts', '// LINT.IfChange(value)\nconst b = 1;\n// LINT.ThenChange()\n');
    f.git('add', '.');
    f.git('commit', '-qm', 'pair');
    f.write('a.ts', '// LINT.IfChange(value)\nconst a = 2;\n// LINT.ThenChange(b.ts:value)\n');
    f.git('add', '.');
    expect(f.check('files').status).toBe(0);
    expect(f.check('message', 'update').stderr).toContain('LINT.IfChange blocks this commit');
    expect(f.check('message', 'update\nNO_IFTTT=the paired value remains valid').status).toBe(0);
  });

  it('requires a proposal or explanation from this pending message', () => {
    const f = fixture();
    f.write('docs/language-design.md', '**Rule 1.1.** A rule.\n');
    f.git('add', '.');
    const refused = f.check('message', 'edit rule');
    expect(refused.status).toBe(2);
    expect(refused.stderr).toContain('Change proposal');
    expect(f.check('message', 'Change: none, fixture instrumentation').status).toBe(0);
  });

  it.skipIf(!hasPython)('gives Doorstop the snapshot root without relying on VCS discovery', () => {
    const f = fixture();
    // Stand in for Doorstop's Python import and CLI contract; no installed package is needed.
    f.write('doorstop.py', '');
    f.write(
      'scripts/doorstop-check.py',
      `import argparse
from pathlib import Path
parser = argparse.ArgumentParser()
parser.add_argument('--project', required=True)
args, _ = parser.parse_known_args()
assert Path(args.project).resolve() == Path.cwd()
Path('doorstop-ran').touch()
`,
    );
    f.git('add', '.');
    const result = f.check('files');
    expect(result.status, result.stderr).toBe(0);
    expect(existsSync(join(f.root, 'doorstop-ran'))).toBe(true);
  });

  describe('merge commits', () => {
    // `feature` edits src/widget.ts; `main` edits a rule. Left with `feature` checked out.
    const diverge = (f: ReturnType<typeof fixture>, mainRule: string, syncReqs = false) => {
      const main = f.git('rev-parse', '--abbrev-ref', 'HEAD').trim();
      f.git('checkout', '-qb', 'feature');
      f.write('src/widget.ts', 'export const value = 5;\n');
      f.git('add', '.');
      f.git('commit', '-qm', 'feature work');
      f.git('checkout', '-q', main);
      f.write('docs/language-design.md', mainRule);
      if (syncReqs) f.sync();
      f.git('add', '.');
      f.git('commit', '-qm', 'main rule');
      f.git('checkout', '-q', 'feature');
      return main;
    };

    it('passes a clean merge without judging what main brought in', () => {
      const f = fixture();
      const main = diverge(f, '**Rule 1.1.** A rule from main.\n');
      f.git('merge', '--no-commit', '--no-ff', main);
      const out = f.hook('Merge main into feature');
      expect(out.status, out.stderr).toBe(0);
    });

    it('still refuses an undeclared rule edited in the merge resolution', () => {
      const f = fixture();
      const main = diverge(f, '**Rule 1.1.** A rule from main.\n');
      f.git('merge', '--no-commit', '--no-ff', main);
      f.write(
        'docs/language-design.md',
        '**Rule 1.1.** A rule from main.\n\n**Rule 1.2.** Extra.\n',
      );
      f.git('add', '.');
      const out = f.hook('merge main');
      expect(out.status).toBe(2);
      expect(out.stderr).toContain('Change proposal');
    });

    // The Claude preflight (`doc-impact.ts --hook`, `.claude/settings.json`) is the second caller
    // of the commit policy. It read a merge against HEAD after the Git hooks had stopped (#901).
    // Its file checks run too, so `main` syncs `reqs/`, and a rule says how it is held.
    const rule = (number: string, text: string) =>
      `**Rule ${number}.** ${text}\n- Enforced by: review.\n`;

    it('passes a clean merge in the Claude preflight too', () => {
      const f = fixture();
      const main = diverge(f, rule('1.1', 'A rule from main.'), true);
      f.git('merge', '--no-commit', '--no-ff', main);
      const out = f.preflight('git commit -m "Merge main into feature"');
      expect(out.status, out.stderr).toBe(0);
    });

    it('reads the working tree of a merge committed with -a the same way', () => {
      const f = fixture();
      const main = diverge(f, rule('1.1', 'A rule from main.'), true);
      f.git('merge', '--no-commit', '--no-ff', main);
      const out = f.preflight('git commit -a -m "Merge main into feature"');
      expect(out.status, out.stderr).toBe(0);
    });

    it('still refuses, in the Claude preflight, an undeclared rule edited in the merge resolution', () => {
      const f = fixture();
      const main = diverge(f, rule('1.1', 'A rule from main.'), true);
      f.git('merge', '--no-commit', '--no-ff', main);
      f.write(
        'docs/language-design.md',
        `${rule('1.1', 'A rule from main.')}\n${rule('1.2', 'Extra.')}`,
      );
      f.sync();
      f.git('add', '.');
      const out = f.preflight('git commit -m "merge main"');
      expect(out.status).toBe(2);
      expect(out.stderr).toContain('Change proposal');
    });

    it('judges a normal commit against HEAD as before', () => {
      const f = fixture();
      f.write('docs/language-design.md', '**Rule 1.1.** A rule.\n');
      f.git('add', '.');
      const out = f.hook('edit rule');
      expect(out.status).toBe(2);
      expect(out.stderr).toContain('Change proposal');
      expect(f.hook('Change: none, fixture instrumentation').status).toBe(0);
    });
  });

  it('rejects malformed Claude input and leaves unrelated tool calls alone', () => {
    const run = (input: string) =>
      spawnSync('bun', [checker, '--hook'], { input, encoding: 'utf8' });
    expect(run('not JSON').status).toBe(2);
    expect(run('{"tool_input":{"command":42}}').status).toBe(2);
    expect(run('{"tool_input":{"command":"git status"}}').status).toBe(0);
  });
});
