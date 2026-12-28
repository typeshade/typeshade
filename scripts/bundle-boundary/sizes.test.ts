import { describe, expect, it } from 'bun:test';
import { ceilingProblems, floorProblems, sizeTable, type Sizes } from './sizes.js';

const sizes = (bytes: number, initial: number, total: number): Sizes => ({
  bytes,
  split: { initial, total },
});

describe('ceilingProblems', () => {
  it('takes a size at its ceiling and refuses one byte more, for each number', () => {
    const ceilings = sizes(100, 50, 120);
    expect(ceilingProblems('a', sizes(100, 50, 120), ceilings)).toEqual([]);
    expect(ceilingProblems('a', sizes(101, 50, 120), ceilings)[0]).toContain('a bytes is 101');
    expect(ceilingProblems('a', sizes(100, 51, 120), ceilings)[0]).toContain('split.initial is 51');
    expect(ceilingProblems('a', sizes(100, 50, 121), ceilings)[0]).toContain('split.total is 121');
    expect(ceilingProblems('a', sizes(101, 51, 121), ceilings)).toHaveLength(3);
  });

  it('refuses a bundle that has no ceiling', () => {
    expect(ceilingProblems('a', sizes(1, 1, 1), undefined)[0]).toContain('has no ceiling');
  });
});

describe('floorProblems', () => {
  it('refuses a bundle that measured nothing', () => {
    const floors = { bytes: 40, initial: 20 };
    expect(floorProblems('a', sizes(40, 20, 60), floors)).toEqual([]);
    expect(floorProblems('a', sizes(39, 19, 60), floors)).toHaveLength(2);
  });
});

describe('sizeTable', () => {
  it('gives each number with its change since the reference and its room', () => {
    const table = sizeTable(
      { a: sizes(101, 49, 120), b: sizes(1, 2, 3) },
      {
        reference: 'c26ef8fdc501fb84b93449bdf1af862a2ee16e45',
        date: '2026-12-23',
        factor: 1.03,
        measured: { a: sizes(100, 50, 120) },
        ceilings: { a: sizes(103, 51, 123) },
      },
    );
    expect(table).toContain('Since `c26ef8fdc` (2026-12-23)');
    expect(table).toContain('| a | bytes | 101 | +1 | 103 | 2 |');
    expect(table).toContain('| a | split.initial | 49 | -1 | 51 | 2 |');
    expect(table).toContain('| a | split.total | 120 | +0 | 123 | 3 |');
    expect(table).toContain('| b | bytes | 1 | none | none | none |');
  });
});
