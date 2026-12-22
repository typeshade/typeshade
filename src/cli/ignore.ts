// === The `.gitignore` rules a `typeshade` directory walk follows (#1001) ===
//
// `typeshade check`, `typeshade sync` and `typeshade migrate` search a directory for `*.shade.ts`. A project keeps
// files there that are not its own sources: the copy a build makes, a cache, a checkout of another
// project that a symbolic link reaches. Its `.gitignore` already says so. This module reads that
// file the way Git does (gitignore(5)), over text, so `run.ts` stays free of the host.
//
// Read: blank lines and `#` comments; `!` to include again; a trailing `/` for a directory only;
// a `/` at the start or in the middle, which fixes a pattern to the directory of its `.gitignore`;
// `*`, `?`, `[…]` and `**`; `\` to quote a character; and trailing spaces, which a `\` can quote.
// Not read: `.git/info/exclude`, the global ignore file, and the case folding of a file system.
// `gitignore-glob.ts` reads one pattern and matches it.
// A file that Git tracks and a pattern matches is ignored here all the same.

import { parseGlob, pathBytes, type Glob } from './gitignore-glob.js';

/** What the walk needs from its host to find the rules above a directory. */
export interface IgnoreHost {
  readFile(path: string): string | undefined;
  /** `'file'`, `'directory'`, or `undefined` when nothing is at `path`. */
  kind(path: string): 'file' | 'directory' | undefined;
}

export interface IgnoreRule {
  /** The directory of the `.gitignore` that holds the rule, as the walk spells it. */
  readonly base: string;
  readonly negated: boolean;
  readonly directoryOnly: boolean;
  readonly namesLastSegment: boolean;
  readonly glob: Glob;
}

function withoutTrailingBlanks(line: string): string {
  let end = 0;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === ' ' || line[i] === '\t') continue;
    if (line[i] === '\\') i++;
    end = i + 1;
  }
  return line.slice(0, end);
}

/** The rules of one `.gitignore`, `text`, which lies in the directory `base`. */
export function parseIgnoreFile(text: string, base: string): IgnoreRule[] {
  const rules: IgnoreRule[] = [];
  for (const raw of text.replace(/^\uFEFF/, '').split('\n')) {
    if (raw.startsWith('#')) continue;
    let line = withoutTrailingBlanks(raw.endsWith('\r') ? raw.slice(0, -1) : raw);
    const negated = line.startsWith('!');
    if (negated) line = line.slice(1);
    const directoryOnly = line.endsWith('/');
    if (directoryOnly) line = line.slice(0, -1);
    if (line === '') continue;
    const glob = parseGlob(line.startsWith('/') ? line.slice(1) : line);
    if (glob === undefined) continue;
    rules.push({ base, negated, directoryOnly, namesLastSegment: !line.includes('/'), glob });
  }
  return rules;
}

/**
 * Whether `rules` ignore the entry at `path`, a directory or a file. The last rule that matches
 * decides, so a deeper `.gitignore` (later in `rules`) overrules a shallower one, and `!` includes
 * again what an earlier rule ignored. A rule applies to the entries below its `base` only.
 *
 * The walk asks about an entry once, where it finds it, and does not enter an ignored directory.
 * That is how Git reads a path too: nothing inside an ignored directory can be included again.
 */
export function isIgnored(
  rules: readonly IgnoreRule[],
  path: string,
  isDirectory: boolean,
): boolean {
  let ignored = false;
  let base: string | undefined;
  let below: Uint8Array | undefined;
  const name = pathBytes(path.slice(path.lastIndexOf('/') + 1));
  for (const rule of rules) {
    if (rule.base !== base) {
      base = rule.base;
      const prefix = `${base}/`;
      below = path.startsWith(prefix) ? pathBytes(path.slice(prefix.length)) : undefined;
    }
    if (below === undefined || (rule.directoryOnly && !isDirectory)) continue;
    if (rule.glob.matches(rule.namesLastSegment ? name : below)) ignored = !rule.negated;
  }
  return ignored;
}

const parentOf = (dir: string): string | undefined => {
  const cut = dir.lastIndexOf('/');
  return cut < 0 ? undefined : dir.slice(0, cut);
};

/**
 * The rules of the `.gitignore` files that apply to the entries of `start` and are not in `start`
 * itself: those of the directories from the root of its repository down to its parent, the
 * repository's root being the nearest directory, `start` included, that holds a `.git`. With no
 * repository around `start`, no file above it is a project's ignore file, and there are no rules.
 * A path that a command names is the walk's start, and nothing above it ignores it.
 */
export function inheritedRules(host: IgnoreHost, start: string): IgnoreRule[] {
  const above: string[] = [];
  let dir: string | undefined = start;
  while (dir !== undefined) {
    if (dir !== start) above.push(dir);
    if (host.kind(`${dir}/.git`) !== undefined)
      return above.reverse().flatMap((d) => {
        const text = host.readFile(`${d}/.gitignore`);
        return text === undefined ? [] : parseIgnoreFile(text, d);
      });
    dir = parentOf(dir);
  }
  return [];
}
