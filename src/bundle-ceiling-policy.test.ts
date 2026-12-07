import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const REFERENCE = 'c4a12d3fa2d4847809eeba52a1278dbedee2346c';
const FACTOR = 1.01;
const OWNER = '`CLAUDE.md` (Merging): past the 1% limit the owner decides';

interface Numbers {
  readonly bytes: number;
  readonly split: { readonly initial: number; readonly total: number };
}

interface CeilingFile {
  readonly reference: string;
  readonly factor: number;
  readonly ceilings: Record<string, Numbers>;
}

const REFERENCE_VALUES: Record<string, Numbers> = {
  'typeshade/runtime': { bytes: 178698, split: { initial: 52043, total: 180803 } },
  'typeshade/emit': { bytes: 124649, split: { initial: 124649, total: 124649 } },
  'typeshade/fuse': { bytes: 123067, split: { initial: 17604, total: 123652 } },
  'typeshade/algorithms': { bytes: 71164, split: { initial: 70143, total: 70143 } },
  'typeshade/random': { bytes: 52741, split: { initial: 51835, total: 51835 } },
};

const OWNER_RAISED: Record<
  string,
  Record<string, { ceiling: number; decided: string; change: string }>
> = {
  'typeshade/runtime': {
    bytes: {
      ceiling: 184319,
      decided: '2026-12-07',
      change: 'OUT-D17, OUT-D18, OUT-S5, OUT-RHI-1',
    },
    'split.total': {
      ceiling: 185854,
      decided: '2026-12-07',
      change: 'OUT-D17, OUT-D18, OUT-S5, OUT-RHI-1',
    },
  },
  'typeshade/emit': {
    bytes: { ceiling: 127025, decided: '2026-12-07', change: '0169' },
    'split.initial': { ceiling: 127025, decided: '2026-12-07', change: '0169' },
    'split.total': { ceiling: 127025, decided: '2026-12-07', change: '0169' },
  },
  'typeshade/fuse': {
    bytes: { ceiling: 126005, decided: '2026-12-07', change: '0169' },
    'split.total': { ceiling: 126457, decided: '2026-12-07', change: '0169' },
  },
};

const readJson = <T>(path: string): T => JSON.parse(readFileSync(`${ROOT}${path}`, 'utf8')) as T;

const flat = (entry: Numbers | undefined): Record<string, number | undefined> => ({
  bytes: entry?.bytes,
  'split.initial': entry?.split?.initial,
  'split.total': entry?.split?.total,
});

const ceilingOf = (value: number): number => Math.floor((value * 101) / 100);

const ceilingFile = readJson<CeilingFile>('scripts/bundle-ceiling.json');
const budgets = readJson<Record<string, Numbers>>('scripts/bundle-budget.json');

describe('the 1% ceiling of the bundle budgets (CLAUDE.md, Merging)', () => {
  it('the ceiling file names the reference commit and the factor 1.01', () => {
    expect(
      { reference: ceilingFile.reference, factor: ceilingFile.factor },
      `scripts/bundle-ceiling.json: reference and factor must be ${REFERENCE} and ${FACTOR}. ${OWNER}`,
    ).toEqual({ reference: REFERENCE, factor: FACTOR });
  });

  it('each ceiling is floor(reference value * 1.01) or a number the owner raised, and no bundle is added or dropped', () => {
    const names = [
      ...new Set([...Object.keys(REFERENCE_VALUES), ...Object.keys(ceilingFile.ceilings)]),
    ];
    const wrong: string[] = [];
    for (const name of names) {
      const reference = flat(REFERENCE_VALUES[name]);
      const held = flat(ceilingFile.ceilings[name]);
      for (const key of Object.keys(held)) {
        const expected =
          OWNER_RAISED[name]?.[key]?.ceiling ??
          (reference[key] === undefined ? undefined : ceilingOf(reference[key]));
        if (held[key] !== expected) {
          wrong.push(
            `${name} ${key}: the ceiling is ${held[key]}, floor(${reference[key]} * ${FACTOR}) is ${expected}`,
          );
        }
      }
    }
    expect(
      wrong,
      `scripts/bundle-ceiling.json differs from floor(reference value * ${FACTOR}) at ${REFERENCE}, or from OWNER_RAISED in src/bundle-ceiling-policy.test.ts. Set each number back to the value shown. A pull request of moves never raises a ceiling. Only a pull request that implements an accepted proposal, or one that fixes a defect of an audit report of docs/audits/ (CLAUDE.md, Merging), raises one, and it lists the new ceiling in OWNER_RAISED. ${OWNER}`,
    ).toEqual([]);
  });

  it('each number of scripts/bundle-budget.json has a ceiling and stays at or under it', () => {
    const problems: string[] = [];
    for (const [name, entry] of Object.entries(budgets)) {
      const ceilings = flat(ceilingFile.ceilings[name]);
      for (const [key, value] of Object.entries(flat(entry))) {
        const ceiling = ceilings[key];
        if (value === undefined) continue;
        if (typeof value !== 'number') {
          problems.push(`${name} ${key}: the budget is ${String(value)}, not a number`);
        } else if (ceiling === undefined) {
          problems.push(`${name} ${key}: the budget is ${value} and there is no ceiling`);
        } else if (value > ceiling) {
          problems.push(`${name} ${key}: the budget is ${value}, over its ceiling of ${ceiling}`);
        }
      }
    }
    expect(
      problems,
      `A budget of scripts/bundle-budget.json is above its ceiling in scripts/bundle-ceiling.json, or has none. Make the bundle smaller, or set the budget at or under the ceiling. Do not raise the ceiling to fit the budget. ${OWNER}`,
    ).toEqual([]);
  });
});
