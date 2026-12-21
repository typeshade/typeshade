import { afterAll, describe, expect, it } from 'bun:test';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { commitDirectory, messageFileOf } from '../scripts/hook-target.js';

const checker = resolve(import.meta.dirname, '../scripts/doc-impact.ts');
const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

function repository(withChecker: boolean): string {
  const root = mkdtempSync(join(tmpdir(), 'typeshade-hook-target-'));
  dirs.push(root);
  execFileSync('git', ['init', '-q'], { cwd: root });
  if (withChecker) {
    mkdirSync(join(root, 'scripts'));
    writeFileSync(
      join(root, 'scripts/doc-impact.ts'),
      "process.stderr.write('judged ' + process.cwd() + '\\n'); process.exit(3);\n",
    );
  }
  return root;
}

function runHook(command: string, cwd?: string) {
  const env = { ...process.env };
  delete env.TYPESHADE_DOCS_ROOT;
  delete env.TYPESHADE_HOOK_REEXEC;
  return spawnSync('bun', [checker, '--hook'], {
    input: JSON.stringify({ cwd, tool_input: { command } }),
    encoding: 'utf8',
    env,
  });
}

describe('the head side of a commit with -a', () => {
  it('reads a CRLF working-tree file as the LF text that the index holds', () => {
    const tree = repository(false);
    writeFileSync(join(tree, 'surface.md'), 'one\ntwo\n');
    execFileSync('git', ['add', '.'], { cwd: tree });
    execFileSync(
      'git',
      ['-c', 'user.name=t', '-c', 'user.email=t@e.invalid', 'commit', '-qm', 'b'],
      {
        cwd: tree,
      },
    );
    writeFileSync(join(tree, 'surface.md'), 'one\r\ntwo\r\n');
    const script = `import { atHead, readDiff } from ${JSON.stringify(pathToFileURL(checker).href)};
      console.log(JSON.stringify(atHead(readDiff('HEAD', false), 'surface.md')));`;
    const run = spawnSync('bun', ['-e', script], {
      cwd: tree,
      encoding: 'utf8',
      env: { ...process.env, TYPESHADE_DOCS_ROOT: tree },
    });
    expect(run.stdout.trim()).toBe(JSON.stringify('one\ntwo\n'));
  });
});

describe('commitDirectory', () => {
  const base = resolve('/work/main');
  it('uses the cwd of the hook input', () => {
    expect(commitDirectory('git commit -m x', base)).toBe(base);
  });
  it('follows git -C, relative and absolute', () => {
    expect(commitDirectory('git -C ../other commit -m x', base)).toBe(resolve('/work/other'));
    expect(commitDirectory('git -C "/elsewhere/tree" commit -m x', base)).toBe(
      resolve('/elsewhere/tree'),
    );
  });
  it('follows a leading cd', () => {
    expect(commitDirectory('cd ../other && git commit -a -m x', base)).toBe(resolve('/work/other'));
  });
});

describe('the Claude commit hook judges the tree the commit runs in', () => {
  it('runs the checker of the cwd work tree', () => {
    const tree = repository(true);
    const run = runHook('git commit -m x', tree);
    expect(run.status).toBe(3);
    expect(run.stderr).toContain('judged');
  });
  it('runs the checker of the work tree named by git -C', () => {
    const tree = repository(true);
    const run = runHook(`git -C "${tree.replaceAll('\\', '/')}" commit -m x`, tmpdir());
    expect(run.status).toBe(3);
  });
  it('lets a commit pass in a repository without the checker', () => {
    const tree = repository(false);
    expect(runHook('git commit -m x', tree).status).toBe(0);
  });
  it('lets a commit pass outside any repository', () => {
    const outside = mkdtempSync(join(tmpdir(), 'typeshade-hook-outside-'));
    dirs.push(outside);
    expect(runHook('git commit -m x', outside).status).toBe(0);
  });
  it('ignores a command that is no commit', () => {
    expect(runHook('git status', repository(true)).status).toBe(0);
  });
});

describe('the message file of a commit', () => {
  const cwd = resolve('/repo');
  it('reads a bare, a double-quoted and a single-quoted path', () => {
    expect(messageFileOf('git commit -F msg.txt', cwd)).toBe(resolve(cwd, 'msg.txt'));
    expect(messageFileOf('git commit -F "my msg.txt"', cwd)).toBe(resolve(cwd, 'my msg.txt'));
    expect(messageFileOf("git commit -a -F 'msg.txt'", cwd)).toBe(resolve(cwd, 'msg.txt'));
  });
  it('reads --file= and --file', () => {
    expect(messageFileOf('git commit --file=msg.txt', cwd)).toBe(resolve(cwd, 'msg.txt'));
    expect(messageFileOf("git commit --file 'msg.txt'", cwd)).toBe(resolve(cwd, 'msg.txt'));
  });
  it('resolves a relative path in the directory the commit runs in', () => {
    expect(messageFileOf("git -C 'sub dir' commit -F msg.txt", cwd)).toBe(
      resolve(cwd, 'sub dir', 'msg.txt'),
    );
  });
  it('reads a Git Bash drive path as a Windows path', () => {
    expect(messageFileOf("git commit -F '/c/tmp/msg.txt'", cwd)).toBe(
      resolve(cwd, 'c:/tmp/msg.txt'),
    );
  });
  it('finds no file in a commit with -m', () => {
    expect(messageFileOf("git commit -m 'Fix -Fallout'", cwd)).toBeUndefined();
  });
});
