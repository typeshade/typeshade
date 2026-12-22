// Verifies: Rule 6.1
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';

const program = (initializer: string, before = ''): string =>
  `"use typeshade";\ninterface A { x: f32 }\n${before}const a = ${initializer};\n` +
  'export function t(): f32 { return a.x; }\n';

const RANGE = 'from 0 to 2147483647, the largest i32';

const one = (part: 'group' | 'binding', remedy: string): string =>
  `The ${part} of "a" must be a whole-number literal ${RANGE}. Write "const a = ${remedy}".`;

const both = (remedy: string): string =>
  `The group and the binding of "a" must be whole-number literals ${RANGE}. ` +
  `Write "const a = ${remedy}".`;

const G1 = 'uniform<A>({ group: 1 })';
const G1B0 = 'uniform<A>({ group: 1, binding: 0 })';

const refused: readonly (readonly [string, string, string])[] = [
  ['uniform<A>({ group: 4294967296 })', one('group', G1), G1],
  ['uniform<A>({ group: 2147483648 })', one('group', G1), G1],
  ['uniform<A>({ group: -1 })', one('group', G1), G1],
  ['uniform<A>({ group: 1.5 })', one('group', G1), G1],
  [
    'uniform<A>({ group: -1, binding: 3 })',
    one('group', 'uniform<A>({ group: 1, binding: 3 })'),
    'uniform<A>({ group: 1, binding: 3 })',
  ],
  [
    'uniform<A>({ group: 2, binding: -3 })',
    one('binding', 'uniform<A>({ group: 2, binding: 0 })'),
    'uniform<A>({ group: 2, binding: 0 })',
  ],
  ['uniform<A>({ group: -1, binding: -3 })', one('group', G1B0), G1B0],
  [
    'uniform<A>(2147483648)',
    one('binding', 'uniform<A>({ binding: 0 })'),
    'uniform<A>({ binding: 0 })',
  ],
  ['uniform<A>(-1)', one('binding', 'uniform<A>({ binding: 0 })'), 'uniform<A>({ binding: 0 })'],
  ['uniform<A>(-1, 0)', one('group', G1B0), G1B0],
  ['uniform<A>(1, -1)', one('binding', G1B0), G1B0],
  ['uniform<A>({ group: 2 }, 3)', both(G1B0), G1B0],
  [
    'storage<A, "read">({ group: -1 })',
    one('group', 'storage<A, "read">({ group: 1 })'),
    'storage<A, "read">({ group: 1 })',
  ],
];

const taken: readonly (readonly [string, number, number])[] = [
  ['uniform<A>()', 0, 0],
  ['uniform<A>({})', 0, 0],
  ['uniform<A>(undefined)', 0, 0],
  ['uniform<A>({ group: 0 })', 0, 0],
  ['uniform<A>({ group: 2147483647 })', 2147483647, 0],
  ['uniform<A>({ binding: 2147483647 })', 0, 2147483647],
  ['uniform<A>({ group: 0x3 })', 3, 0],
  ['uniform<A>({ group: (3) })', 3, 0],
  ['uniform<A>({ "group": 3 })', 3, 0],
  ['uniform<A>({ ["group"]: 3 })', 3, 0],
  ['uniform<A>({ group: undefined, binding: 2 })', 0, 2],
  ['uniform<A>(3)', 0, 3],
  ['uniform<A>(3, undefined)', 0, 3],
  ['uniform<A>(3, 4)', 3, 4],
];

describe('the group and the binding of a call-form resource (issue #2383, Rule 6.1)', () => {
  it.each(refused)('refuses %s in both halves, and takes its remedy', (written, text, remedy) => {
    bothRefuse(program(written), 'TS8028', text);
    bothTake(program(remedy));
  });

  it('refuses a group that a constant names', () => {
    bothRefuse(program('uniform<A>({ group: N })', 'const N = 1;\n'), 'TS8028', one('group', G1));
    bothRefuse(program('uniform<A>(N)', 'const N = 1;\n'), 'TS8028', both(G1B0));
  });

  it.each([['uniform<A>({ ...o })'], ['uniform<A>(o)']])(
    'refuses the options of %s, which it cannot read',
    (written) => {
      const halves = bothHalves(program(written));
      const line = `typeshade TS8028: ${both(G1B0)}`;
      expect(halves.compiler).toEqual([line]);
      expect(halves.editor).toContain(line);
    },
  );

  it.each(taken)('takes %s as group %d, binding %d', (written, group, binding) => {
    const { result } = bothTake(program(written));
    expect(result.wgsl).toContain(`@group(${group}) @binding(${binding}) var<uniform> a`);
  });
});
