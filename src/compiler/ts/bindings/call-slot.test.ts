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

const refused: readonly (readonly [string, (remedy: string) => string, string])[] = [
  ['uniform<A>({ group: 4294967296 })', (r) => one('group', r), G1],
  ['uniform<A>({ group: 2147483648 })', (r) => one('group', r), G1],
  ['uniform<A>({ group: -1 })', (r) => one('group', r), G1],
  ['uniform<A>({ group: 1.5 })', (r) => one('group', r), G1],
  [
    'uniform<A>({ group: -1, binding: 3 })',
    (r) => one('group', r),
    'uniform<A>({ group: 1, binding: 3 })',
  ],
  ['uniform<A>({ group: 2, binding: -3 })', (r) => one('binding', r), 'uniform<A>({ group: 2 })'],
  ['uniform<A>({ group: -1, binding: -3 })', (r) => one('group', r), G1],
  ['uniform<A>(2147483648)', (r) => one('binding', r), 'uniform<A>()'],
  ['uniform<A>(-1)', (r) => one('binding', r), 'uniform<A>()'],
  ['uniform<A>(-1, undefined)', (r) => one('binding', r), 'uniform<A>()'],
  ['uniform<A>(-1, 0)', (r) => one('group', r), 'uniform<A>({ group: 1, binding: 0 })'],
  ['uniform<A>(1, -1)', (r) => one('binding', r), G1],
  ['uniform<A>(undefined, 3)', (r) => one('group', r), 'uniform<A>({ group: 1, binding: 3 })'],
  ['uniform<A>({ group: 2 }, 3)', both, 'uniform<A>({ group: 2, binding: 3 })'],
  ['storage<A, "read">({ group: -1 })', (r) => one('group', r), 'storage<A, "read">({ group: 1 })'],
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
    bothRefuse(program(written), 'TS8028', text(remedy));
    bothTake(program(remedy));
  });

  it('refuses a group that a constant names', () => {
    bothRefuse(program('uniform<A>({ group: N })', 'const N = 1;\n'), 'TS8028', one('group', G1));
    bothRefuse(program('uniform<A>(N)', 'const N = 1;\n'), 'TS8028', both(G1));
  });

  it.each([['uniform<A>({ ...o })'], ['uniform<A>(o)']])(
    'refuses the options of %s, which it cannot read',
    (written) => {
      const halves = bothHalves(program(written));
      const line = `typeshade TS8028: ${both(G1)}`;
      expect(halves.compiler).toEqual([line]);
      expect(halves.editor).toContain(line);
    },
  );

  it('names a slot that no earlier binding holds', () => {
    const beside = (first: string, written: string): string =>
      program(written, `const b = ${first};\n`);
    const pairs = [
      ['uniform<A>()', 'uniform<A>(-1)', one('binding', 'uniform<A>()'), 'uniform<A>()'],
      [
        'uniform<A>({ group: 1, binding: 0 })',
        'uniform<A>({ group: -1, binding: 0 })',
        one('group', 'uniform<A>({ group: 2, binding: 0 })'),
        'uniform<A>({ group: 2, binding: 0 })',
      ],
    ] as const;
    for (const [first, written, text, remedy] of pairs) {
      bothRefuse(beside(first, written), 'TS8028', text);
      bothTake(beside(first, remedy));
    }
  });

  it('keeps the access mode that the removed option named', () => {
    const line = `typeshade TS8028: ${one('group', 'storage<A, "read">({ group: 1 })')}`;
    const halves = bothHalves(program('storage<A>({ group: -1, access: "read" })'));
    expect(halves.compiler).toEqual([line]);
    expect(halves.editor).toContain(line);
  });

  it('names a line that compiles beside a refused access mode', () => {
    const written = 'storage<A, "write">({ group: -1 })';
    const remedy = 'storage<A, "read_write">({ group: 1 })';
    const { compiler, editor } = bothHalves(program(written));
    const line = `typeshade TS8028: ${one('group', remedy)}`;
    expect(compiler).toHaveLength(2);
    expect(compiler[0]).toStartWith('typeshade TS8002: storage<T, Access> Access is');
    expect(compiler[1]).toBe(line);
    expect(editor).toContain(line);
    bothTake(program(remedy));
  });

  it.each(taken)('takes %s as group %d, binding %d', (written, group, binding) => {
    const { result } = bothTake(program(written));
    expect(result.wgsl).toContain(`@group(${group}) @binding(${binding}) var<uniform> a`);
  });
});
