import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';
import {
  foundMisplaced,
  misplacedTests,
  readTestLocationBaseline,
} from './test-location-policy.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

describe('a test file stands beside the source file of its name (CLAUDE.md, Where a test file lives)', () => {
  const found = foundMisplaced(ROOT);
  const known = readTestLocationBaseline(ROOT);

  it('no test file is misplaced outside the baseline', () => {
    const fresh = Object.entries(found)
      .filter(([path]) => !known.includes(path))
      .map(([path, sources]) => `${path} carries the name of ${sources.join(', ')}`);
    expect(
      fresh,
      'A test file that carries the name of a source file stands beside that source file. ' +
        'Move the test beside the source named here. If the test drives several files, ' +
        'name it for its feature. Do not add a line to scripts/test-location-baseline.json.',
    ).toEqual([]);
  });

  it('the baseline lists no file that is gone or no longer misplaced', () => {
    const stale = known.filter((path) => found[path] === undefined);
    expect(
      stale,
      'Run `bun run bake:test-location-baseline`: the baseline only goes down.',
    ).toEqual([]);
  });

  it('the baseline is sorted', () => {
    expect(known).toEqual([...known].sort());
  });
});

describe('misplacedTests', () => {
  it('accepts a test beside its source', () => {
    expect(misplacedTests(['src/a/x.ts', 'src/a/x.test.ts'])).toEqual({});
  });

  it('names the source of a test that stands elsewhere', () => {
    expect(misplacedTests(['src/a/lower/x.ts', 'src/a/x.test.ts'])).toEqual({
      'src/a/x.test.ts': ['src/a/lower/x.ts'],
    });
  });

  it('does not judge a test that matches no source', () => {
    expect(misplacedTests(['src/a/y.ts', 'src/a/x.test.ts'])).toEqual({});
  });

  it('reads a .spec.ts file as a test', () => {
    expect(misplacedTests(['src/b/x.ts', 'src/a/x.spec.ts'])).toEqual({
      'src/a/x.spec.ts': ['src/b/x.ts'],
    });
  });

  it('names every source of the same name', () => {
    expect(misplacedTests(['src/c/x.ts', 'src/b/x.ts', 'src/a/x.test.ts'])).toEqual({
      'src/a/x.test.ts': ['src/b/x.ts', 'src/c/x.ts'],
    });
  });

  it('does not count a test, a declaration or a shader source as a source', () => {
    expect(
      misplacedTests(['src/b/x.test.ts', 'src/b/x.d.ts', 'src/b/x.shade.ts', 'src/a/x.test.ts']),
    ).toEqual({});
  });
});
