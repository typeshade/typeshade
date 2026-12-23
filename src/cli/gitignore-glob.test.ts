import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'bun:test';
import { parseGlob, pathBytes } from './gitignore-glob.js';
import { isIgnored, parseIgnoreFile } from './ignore.js';

const matches = (glob: string, path: string): boolean =>
  parseGlob(glob)?.matches(pathBytes(path)) ?? false;

describe('the work of a match', () => {
  const name = 'a'.repeat(2000);

  it('is bounded by the length of the pattern times the length of the path', () => {
    expect(matches(`${'*a'.repeat(200)}b`, name)).toBe(false);
    expect(matches(`${'*a'.repeat(200)}*`, name)).toBe(true);
    expect(matches(`${'**/a/'.repeat(200)}b`, 'a/'.repeat(1000))).toBe(false);
    expect(matches(`${'[a]*'.repeat(200)}b`, name)).toBe(false);
    expect(matches(`[${'b'.repeat(2000)}]`, 'a')).toBe(false);
  });

  it('is bounded by the length of the file where the file is read', () => {
    const long = 200_000;
    expect(parseIgnoreFile(`${' '.repeat(long)}x`, '/p')).toHaveLength(1);
    expect(parseIgnoreFile(`[${'[:'.repeat(long)}`, '/p')).toEqual([]);
    expect(parseIgnoreFile(`[${'[:'.repeat(long)}x]`, '/p')).toHaveLength(1);
    expect(parseIgnoreFile(`[[:${'a'.repeat(long)}:]]`, '/p')).toEqual([]);
  });
});

const bytesTaken = (glob: string): string => {
  let taken = '';
  for (let code = 1; code < 128; code++)
    if (matches(glob, String.fromCharCode(code))) taken += String.fromCharCode(code);
  return taken;
};

describe('a bracket', () => {
  it('takes the first end alone from a range whose ends are reversed', () => {
    expect('amz'.split('').filter((c) => matches('[z-a]', c))).toEqual(['z']);
    expect(matches('[z-am]', 'm')).toBe(true);
    expect(matches('[!z-a]', 'm')).toBe(true);
    expect(() => parseIgnoreFile('[z-a]\nbuild\n', '/p')).not.toThrow();
    expect(isIgnored(parseIgnoreFile('[z-a]\nbuild\n', '/p'), '/p/build', true)).toBe(true);
  });

  it('takes the characters of a named class, and no path where the name is unknown', () => {
    expect(bytesTaken('[[:digit:]]')).toBe('0123456789');
    expect(bytesTaken('[[:xdigit:]]')).toBe('0123456789ABCDEFabcdef');
    expect(bytesTaken('[[:blank:]]')).toBe('\t ');
    expect(bytesTaken('[![:print:]]')).toBe(bytesTaken('[[:cntrl:]]'));
    expect(parseGlob('[[:letter:]]')).toBeUndefined();
  });
});

describe('two asterisks', () => {
  it('span directories after a literal start, as in Git', () => {
    expect(matches('a**/b', 'ax/y/b')).toBe(true);
    expect(matches('a**/b', 'ax/yb')).toBe(false);
    expect(matches('?a**/b', 'xax/y/b')).toBe(false);
  });

  it('span directories before a quoted slash, as in Git', () => {
    expect(matches('c**\\/d', 'cx/y/d')).toBe(true);
    expect(matches('**\\/d', 'd')).toBe(false);
  });
});

const PIECES = (
  'a|b|c|a|b|/|/|*|*|**|**/|/**|/**/|?|[ab]|[a-c]|[!a]|[^b]|[c-a]|[!c-a]|[]a]|[!]a]|[a-]|[-a]|' +
  '[\\]a]|[a\\-c]|[a-\\c]|[[:alpha:]]|[[:digit:]-a]|[![:lower:]]|[[:nope:]]|[[:a]|[[:]|' +
  '[a[:alpha:]|[[:punct:]a]|[+-0]|[a/b]|[|[a|]|\\a|\\*|\\?|\\[|\\\\|\\/|\\|-|!|^|:|é|[é]|[a-é]| |\\ |.|#'
).split('|');
const CHARACTERS = [...'aaabbbc-*?[]\\é .!^:0#+'];

function generator(seed: number) {
  let state = seed;
  const below = (n: number): number => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    return (state >>> 8) % n;
  };
  const some = (from: readonly string[], most: number): string[] =>
    Array.from({ length: 1 + below(most) }, () => from[below(from.length)]!);
  const pattern = (): string =>
    `${['', '', '', '!'][below(4)]}${['', '', '', '/'][below(4)]}${some(PIECES, 6).join('')}`;
  return {
    below,
    text: (): string => Array.from({ length: 1 + below(3) }, pattern).join('\n'),
    path: (): string =>
      Array.from({ length: 1 + below(4) }, () => some(CHARACTERS, 3).join('')).join('/'),
  };
}

const gitReady = process.platform !== 'win32' && spawnSync('git', ['--version']).status === 0;

describe.runIf(gitReady)('git check-ignore', () => {
  function verdictsOfGit(root: string, paths: readonly string[]): ReadonlySet<string> {
    const inherited = Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_'));
    const env = {
      ...Object.fromEntries(inherited),
      HOME: root,
      XDG_CONFIG_HOME: root,
      GIT_CONFIG_NOSYSTEM: '1',
    };
    execFileSync('git', ['init', '-q'], { cwd: root, env });
    const out = spawnSync('git', ['-c', 'core.ignorecase=false', 'check-ignore', '-z', '--stdin'], {
      cwd: root,
      env,
      input: `${paths.join('\0')}\0`,
      encoding: 'utf8',
    });
    expect<unknown>([0, 1], out.stderr).toContain(out.status);
    return new Set(out.stdout.split('\0').filter(Boolean));
  }

  function inScratch(body: (root: string) => void): void {
    const root = mkdtempSync(join(tmpdir(), 'typeshade-glob-git-'));
    try {
      body(root);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }

  function verdictOfWalk(text: string, project: string, path: string): boolean {
    const rules = parseIgnoreFile(text, project);
    const segments = path.split('/');
    return segments.some((_, i) => {
      const entry = `${project}/${segments.slice(0, i + 1).join('/')}`;
      const isDirectory =
        i < segments.length - 1 ||
        statSync(entry, { throwIfNoEntry: false })?.isDirectory() === true;
      return isIgnored(rules, entry, isDirectory);
    });
  }

  it('gives the same verdict on generated patterns and paths', () => {
    inScratch((root) => {
      const make = generator(20261222);
      const cases = Array.from({ length: 1500 }, (_, k) => {
        const project = `r${k}`;
        const text = make.text();
        mkdirSync(join(root, project));
        writeFileSync(join(root, project, '.gitignore'), text);
        const paths = Array.from({ length: 8 }, make.path).filter(
          (p) => !p.split('/').some((s) => s === '.' || s === '..'),
        );
        for (const p of paths)
          if (make.below(3) === 0) mkdirSync(join(root, project, p), { recursive: true });
        return { project, text, paths };
      });
      const all = cases.flatMap((c) => c.paths.map((path) => ({ ...c, path })));
      const ignored = verdictsOfGit(
        root,
        all.map((c) => `${c.project}/${c.path}`),
      );
      const differ = all
        .filter(
          (c) =>
            verdictOfWalk(c.text, join(root, c.project), c.path) !==
            ignored.has(`${c.project}/${c.path}`),
        )
        .map((c) => [c.text, c.path]);
      expect(differ).toEqual([]);
      expect(ignored.size).toBeGreaterThan(all.length / 20);
      expect(ignored.size).toBeLessThan(all.length / 2);
    });
  });

  it('gives the same verdict on every ASCII character for each named class', () => {
    inScratch((root) => {
      const classes =
        'alnum alpha blank cntrl digit graph lower print punct space upper xdigit'.split(' ');
      const names = Array.from({ length: 127 }, (_, i) => String.fromCharCode(i + 1)).filter(
        (c) => c !== '/' && c !== '.',
      );
      const ignored = (() => {
        for (const name of classes) {
          mkdirSync(join(root, name));
          writeFileSync(join(root, name, '.gitignore'), `x[[:${name}:]]\n`);
        }
        return verdictsOfGit(
          root,
          classes.flatMap((name) => names.map((c) => `${name}/x${c}`)),
        );
      })();
      for (const name of classes)
        expect(
          names.filter((c) => matches(`x[[:${name}:]]`, `x${c}`)),
          name,
        ).toEqual(names.filter((c) => ignored.has(`${name}/x${c}`)));
      expect(ignored.size).toBeGreaterThan(300);
    });
  });
});
