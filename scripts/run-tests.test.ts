import { describe, expect, it } from 'bun:test';
import { filesWithoutTests } from './run-tests.js';

const suite = (name: string, tests: number): string =>
  `<testsuite name="${name}" file="${name}" tests="${tests}" assertions="0">\n</testsuite>\n`;

describe('filesWithoutTests', () => {
  it('names a file whose suite holds no test', () => {
    const junit = suite('src/a.test.ts', 0) + suite('src/b.test.ts', 2);
    expect(filesWithoutTests(junit)).toEqual(['src/a.test.ts']);
  });

  it('counts a file whose tests are all skipped as a file with tests', () => {
    expect(filesWithoutTests(suite('src/c.test.ts', 1))).toEqual([]);
  });

  it('ignores a describe block that holds no test', () => {
    const nested =
      '<testsuite name="a block" file="src/d.test.ts" tests="0" assertions="0">\n</testsuite>\n';
    expect(filesWithoutTests(nested)).toEqual([]);
  });
});
