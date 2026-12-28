import { describe, expect, test } from 'bun:test';
import { compare, judge } from './compare.js';

const stats = (instructions: number) => ({ instructions, sgprs: 8, vgprs: 4 });
const entry = (id: string, instructions: number, source = 's') => ({
  id,
  source,
  stats: stats(instructions),
});

describe('judge', () => {
  test('needs both more than 5% and at least 16 instructions', () => {
    expect(judge(stats(100), stats(115))).toBe('grew');
    expect(judge(stats(100), stats(116))).toBe('regression');
    expect(judge(stats(1000), stats(1050))).toBe('grew');
    expect(judge(stats(1000), stats(1051))).toBe('regression');
  });

  test('ignores a change under 1%', () => {
    expect(judge(stats(1000), stats(1009))).toBe('same');
    expect(judge(stats(1000), stats(991))).toBe('same');
    expect(judge(stats(1000), stats(1010))).toBe('grew');
    expect(judge(stats(1000), stats(990))).toBe('shrank');
  });
});

describe('compare', () => {
  test('does not judge a changed source, and lists added and removed entries', () => {
    const rows = compare(
      [entry('changed', 100), entry('gone', 1), entry('slow', 100)],
      [entry('changed', 900, 't'), entry('new', 1), entry('slow', 200)],
    );
    expect(rows.map((r) => [r.id, r.status])).toEqual([
      ['changed', 'source changed'],
      ['gone', 'removed'],
      ['new', 'added'],
      ['slow', 'regression'],
    ]);
  });

  test('tells an entry that broke from one that the base could not measure', () => {
    const broken = { id: 'a', source: 's', error: 'no SPIR-V' };
    expect(compare([entry('a', 1)], [broken])[0]).toMatchObject({
      status: 'broken',
      reason: 'this checkout: no SPIR-V',
    });
    expect(compare([entry('a', 1, 't')], [broken])[0]!.status).toBe('broken');
    expect(compare([broken], [entry('a', 1)])[0]).toMatchObject({
      status: 'unmeasured',
      reason: 'base: no SPIR-V',
    });
  });
});
