import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';

const WORD = String.raw`("[^"]*"|'[^']*'|[^\s;&|]+)`;
const CD = new RegExp(String.raw`(?:^|[;&|]\s*|&&\s*)cd\s+${WORD}\s*(?:&&|;)`);
const GIT_C = new RegExp(String.raw`\bgit\s+(?:-\w+\s+\S+\s+)*?-C\s+${WORD}`);

const MESSAGE_FILE = new RegExp(String.raw`(?:^|\s)(?:-F|--file)(?:=|\s+)${WORD}`);

function unquote(word: string): string {
  const bare = /^(["'])(.*)\1$/.exec(word)?.[2] ?? word;
  return bare.replace(/^\/([a-zA-Z])\//, '$1:/');
}

/** The directory a Bash command runs its `git commit` in: the hook input's cwd, then a leading
 * `cd <dir> &&`, then `git -C <dir>`. */
export function commitDirectory(command: string, cwd: string): string {
  let dir = resolve(cwd);
  const cd = CD.exec(command)?.[1];
  if (cd) dir = resolve(dir, unquote(cd));
  const c = GIT_C.exec(command)?.[1];
  if (c) dir = resolve(dir, unquote(c));
  return dir;
}

/** The message file of a `git commit -F <file>` or `--file=<file>`, unquoted and resolved
 * against the directory the commit runs in, as Git resolves it. */
export function messageFileOf(command: string, cwd: string): string | undefined {
  const word = MESSAGE_FILE.exec(command)?.[1];
  return word === undefined ? undefined : resolve(commitDirectory(command, cwd), unquote(word));
}

/** The top level of the Git work tree that holds `dir`, or null when `dir` is in none. */
export function topLevelOf(dir: string): string | null {
  try {
    const top = execFileSync('git', ['rev-parse', '--show-toplevel'], {
      cwd: dir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return top ? realpathSync(top) : null;
  } catch {
    return null;
  }
}

export function sameDirectory(a: string, b: string): boolean {
  return realpathSync(a).toLowerCase() === realpathSync(b).toLowerCase();
}
