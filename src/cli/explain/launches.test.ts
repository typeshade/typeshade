import { describe, expect, it } from 'bun:test';
import { linkAll, type Launch } from './launches.js';
import type { LinkResult } from './page.js';

const link = { linked: true } as LinkResult;
const answered = (n: number): Launch => ({ answers: Array.from({ length: n }, () => link) });

function plan(programs: string, launches: readonly Launch[]) {
  const starts: string[] = [];
  const found = linkAll(
    [...programs],
    (p) => `"${p}"`,
    ({ programs: some, how }) => {
      starts.push(`${some.join('')}: ${how}`);
      return launches[starts.length - 1] ?? answered(some.length);
    },
  );
  const why = [...programs].map((p) => {
    const outcome = found.get(p)!;
    return 'why' in outcome ? outcome.why : 'linked';
  });
  return { starts, why };
}

const nothing: Launch = { nothing: 'limit' };

describe('the launches of the browser (change 0232, rules 5 to 8)', () => {
  it('is one for a call', () => {
    expect(plan('abc', []).starts).toEqual(['abc: once for 3 programs']);
    expect(plan('a', []).starts).toEqual(['a: once for 1 program']);
    expect(plan('', []).starts).toEqual([]);
  });

  it('takes the rest in the next launch when the page stopped after 1 minute', () => {
    expect(plan('abcd', [answered(1), answered(2)])).toEqual({
      starts: ['abcd: once for 4 programs', 'bcd: again for 3 programs', 'd: again for 1 program'],
      why: ['linked', 'linked', 'linked', 'linked'],
    });
  });

  it('gives each entry with no result a launch of its own', () => {
    expect(plan('abc', [nothing, answered(1), nothing])).toEqual({
      starts: [
        'abc: once for 3 programs',
        'a: again for "a" alone',
        'b: again for "b" alone',
        'c: again for "c" alone',
      ],
      why: ['linked', 'limit', 'linked'],
    });
    const lost: Launch = { answers: [link], lost: 'lost' };
    expect(plan('abc', [lost, { answers: [], lost: 'lost' }])).toEqual({
      starts: ['abc: once for 3 programs', 'b: again for "b" alone', 'c: again for "c" alone'],
      why: ['linked', 'lost', 'linked'],
    });
  });

  it('stops when the first launch and the first single one both give nothing', () => {
    expect(plan('abcd', [nothing, nothing])).toEqual({
      starts: ['abcd: once for 4 programs', 'a: again for "a" alone'],
      why: ['limit', 'limit', 'limit', 'limit'],
    });
  });

  it('does not repeat the launch of a single program', () => {
    expect(plan('a', [nothing])).toEqual({ starts: ['a: once for 1 program'], why: ['limit'] });
    expect(plan('ab', [answered(1), nothing])).toEqual({
      starts: ['ab: once for 2 programs', 'b: again for 1 program'],
      why: ['linked', 'limit'],
    });
  });

  it('does not start again when no launch can help', () => {
    const never: Launch = { never: 'no WebGL2' };
    expect(plan('abc', [never])).toEqual({
      starts: ['abc: once for 3 programs'],
      why: ['no WebGL2', 'no WebGL2', 'no WebGL2'],
    });
    expect(plan('abc', [nothing, answered(1), never])).toEqual({
      starts: ['abc: once for 3 programs', 'a: again for "a" alone', 'b: again for "b" alone'],
      why: ['linked', 'no WebGL2', 'no WebGL2'],
    });
  });

  it('ends for a browser that answers with nothing each time', () => {
    const empty: Launch = { answers: [] };
    const { starts, why } = plan(
      'abcdef',
      Array.from({ length: 20 }, () => empty),
    );
    expect(starts).toHaveLength(2);
    expect(new Set(why).size).toBe(1);
  });
});
