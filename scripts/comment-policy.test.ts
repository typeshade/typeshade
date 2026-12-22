import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';
import {
  NECESSARY_SHARE,
  bannedCommentLines,
  commentLines,
  countAllComments,
  publicDefinitions,
  readBaseline,
} from './comment-policy.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

describe('a file of src/ gains no comment (CLAUDE.md, Comments)', () => {
  const counted = countAllComments(ROOT);
  const found = counted.banned;
  const known = readBaseline(ROOT);

  it('no file has more comment lines than scripts/comment-baseline.json records', () => {
    const grown = Object.entries(found)
      .filter(([path, lines]) => lines > (known[path] ?? 0))
      .map(([path, lines]) => `${path}: ${lines} lines, the baseline records ${known[path] ?? 0}`);
    expect(
      grown,
      'Each file gained comment lines (CLAUDE.md, Comments). Write no comment: name the thing so the code says it, ' +
        'hold an invariant with a test or an assert, and put the reason for a change in the ' +
        'commit message. A doc comment stays only on a definition of src/__api__/surface.md. ' +
        'Do not raise a number in scripts/comment-baseline.json.',
    ).toEqual([]);
  });

  it('the baseline records no more comment lines than a file has', () => {
    const stale = Object.entries(known)
      .filter(([path, lines]) => lines > (found[path] ?? 0))
      .map(
        ([path, lines]) =>
          `${path}: the baseline records ${lines}, the file has ${found[path] ?? 0}`,
      );
    expect(
      stale,
      'Each file has fewer comment lines than scripts/comment-baseline.json records ' +
        '(CLAUDE.md, Comments). Run `bun run bake:comment-baseline`: the baseline only goes down.',
    ).toEqual([]);
  });

  it('the necessary comments stay within one line in a hundred', () => {
    expect(
      counted.necessary,
      'A comment that begins "Why:" is a necessary one (CLAUDE.md, Comments). Together they ' +
        `take more than ${NECESSARY_SHARE * 100}% of the lines of src/. Remove each Why: comment ` +
        'that a name, a test or an assert can say instead. Do not add a Why: comment to make room.',
    ).toBeLessThanOrEqual(Math.floor(counted.lines * NECESSARY_SHARE));
  });

  it('spares a comment that begins Why:, with the lines that continue it', () => {
    const keys = publicDefinitions('');
    const text = [
      '// A header on the first line.',
      '',
      '// Why: fdlibm splits at 7/16, where the polynomial',
      '// stops being exact.',
      'const split = 7 / 16;',
      '',
      '// why not',
      'const other = 1; // Why: a trailing reason',
      '/* Why: a block',
      '   of two lines */',
      'const third = 2;',
    ].join('\n');
    expect(commentLines('src/a.ts', text, keys)).toEqual({ banned: 2, necessary: 5 });
  });

  it('counts a comment, and spares a marker and the doc comment of a public definition', () => {
    const keys = publicDefinitions('src/a.ts#shown — function\n');
    const text = [
      '/** Shown to a consumer. */',
      'export function shown(): number {',
      '  // why',
      '  return 1;',
      '}',
      '/** Internal. */',
      'function hidden(): number {',
      '  return 2; // trailing',
      '}',
      '// LINT.IfChange(label)',
      'export const other = hidden();',
    ].join('\n');
    expect(bannedCommentLines('src/a.ts', text, keys)).toBe(3);
    expect(bannedCommentLines('src/a.ts', 'const s = "// not a comment";', keys)).toBe(0);
  });

  it('spares the doc comment of a public definition that follows another statement', () => {
    const keys = publicDefinitions('src/a.ts#shown — function\n');
    const text = [
      "import { x } from './x.js';",
      '',
      '/** Shown to a consumer. */',
      'export function shown(): number {',
      '  return x;',
      '}',
    ].join('\n');
    expect(bannedCommentLines('src/a.ts', text, keys)).toBe(0);
  });
});
