import { describe, expect, it } from 'bun:test';
import { compareIssues, formatComparison, stateFromReply } from './issue-status.js';

const form = { source: '', want: 1 };
const right = { a: form };
const wrong = { a: form, b: { ...form, now: { value: [2] } } };

describe('issues:status', () => {
  const comparison = compareIssues(
    [
      { number: 1, forms: right },
      { number: 2, forms: wrong },
      { number: 3, forms: wrong },
      { number: 4, forms: right },
    ],
    (number) => (number <= 2 ? 'open' : 'closed'),
  );

  it('separates the issues whose state and forms disagree', () => {
    expect(comparison).toEqual({
      closable: [1],
      closedButWrong: [3],
      openAndWrong: 1,
      closedAndRight: 1,
    });
  });

  it('prints each list and both counts', () => {
    expect(formatComparison(comparison)).toContain('  #1\nClosed on GitHub');
    expect(formatComparison(comparison)).toContain('  #3\nOpen and still wrong: 1');
    expect(formatComparison(compareIssues([], () => 'open'))).toContain('  none');
  });

  it('refuses a reply without a state', () => {
    expect(stateFromReply(5, '{"state":"closed"}')).toBe('closed');
    expect(() => stateFromReply(5, '{"message":"Not Found"}')).toThrow('issue 5');
  });
});
