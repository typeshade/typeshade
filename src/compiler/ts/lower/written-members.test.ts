// Verifies: Rule 5.1
import { describe, expect, it } from 'bun:test';
import { bothHalves } from '../../../testing/both-halves.js';

const program = (decls: string): string =>
  `"use typeshade";\n${decls}\nexport function t(): i32 { return 1; }\n`;

const notAValue = (cls: string, member: string): string =>
  `typeshade TS8022: "${cls}" is a class of static members, not a value: its values are its members, ${cls}.${member}.`;

const CYCLES: readonly (readonly [string, string, string])[] = [
  ['itself', 'class S0 { static K = S0.K; }', notAValue('S0', 'K')],
  ['a second member', 'class S0 { static K = S0.Q; static Q = S0.K; }', notAValue('S0', 'K')],
  [
    'another class',
    'class S0 { static K = S1.Q; }\nclass S1 { static Q = S0.K; }',
    notAValue('S1', 'Q'),
  ],
  [
    'a namespace constant',
    'class S0 { static K = N.K; }\nnamespace N { export const K = S0.K; }',
    'typeshade TS8022: Unknown identifier "N".',
  ],
  ['a module constant', 'const M = S0.K;\nclass S0 { static K = M; }', notAValue('S0', 'K')],
  [
    'a field of a new object',
    'class S0 { k = new S0().k; }',
    'typeshade TS8010: Field "k" on "S0" needs a type, which "new S0().k" does not name. Write "k: T = ...".',
  ],
];

describe('the shape of a field whose initializer reads itself (issue #2894)', () => {
  it.each(CYCLES)('refuses a cycle through %s in both halves', (_, decls, said) => {
    const { compiler, editor } = bothHalves(program(decls));
    expect(compiler).toEqual([said]);
    expect(editor).toContain(said);
  });

  it('still reads the written type of a field after a cycle and at the end of a long chain', () => {
    const chain = Array.from({ length: 40 }, (_, i) => `static K${i + 1} = S0.K${i};`).join(' ');
    const decls = `class V { v = u32(0); }\nclass S0 { static K0 = new V(); ${chain} }`;
    const source =
      `"use typeshade";\n${decls}\nexport function t(): u32 { ` +
      'const s = new V(); s.v = 3000000000 | 0; return s.v; }\n';
    const { compiler } = bothHalves(source);
    expect(compiler.filter((d) => d.includes('written for "v" of "V"'))).toHaveLength(1);
  });

  it('reads each field once where the fields before it are read twice', () => {
    const fields = Array.from(
      { length: 24 },
      (_, i) => `static K${i + 1} = C ? S0.K${i} : S0.K${i};`,
    );
    const source = program(`const C = true;\nclass S0 { static K0 = 7; ${fields.join(' ')} }`);
    expect(bothHalves(source).compiler).toHaveLength(1);
  });
});
