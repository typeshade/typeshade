import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../core/oracle.js';
import { bothRefuse, bothTake, type BothHalvesOptions } from '../../../testing/both-halves.js';
import { TS_CODES } from '../codes.js';

const D = '"use typeshade";\n';

const linked = (library: string): BothHalvesOptions => ({
  compile: {
    readDocument: (name) => (name.endsWith('l.shade.ts') ? `${D}${library}` : undefined),
  },
});

const program = (names: string, head: string, value = 'E.u'): string =>
  `${D}${names} from './l.shade.ts';\n${head}\n` +
  `export function g(x: i32): i32 { return ${value} + x; }\n`;

const gives = (source: string, library: string, want: number): void => {
  const { result } = bothTake(source, linked(library));
  expect(compileModule(result.module).fns['g']!(4)).toBe(want);
};

describe('a name of the host in the initializer of an enum member', () => {
  const OVERRIDE = 'export const p: override<i32> = 100;';
  const UNIFORM = 'export declare const p: uniform<i32>;';
  const unknown = 'Unknown identifier "p".';
  const noMember = '"E" has no member "u".';

  it.each([
    ['an override by an alias', OVERRIDE, 'import { p as a }', 'enum E { p = 3, u = a + 1 }'],
    ['an override of the module', OVERRIDE, 'import * as l', 'enum E { p = 3, u = l.p + 1 }'],
    [
      'an override in a later declaration',
      OVERRIDE,
      'import { p as a }',
      'enum E { p = 3 }\nenum E { u = a + 1 }',
    ],
    ['a uniform by an alias', UNIFORM, 'import { p as a }', 'enum E { p = 3, u = a + 1 }'],
  ])('refuses %s under a member of its name', (_, library, names, head) => {
    bothRefuse(program(names, head), TS_CODES.UNKNOWN_NAME, unknown, linked(library));
  });

  it('refuses the same read with no such member', () => {
    for (const library of [OVERRIDE, UNIFORM])
      bothRefuse(
        program('import { p as a }', 'enum E { u = a + 1 }'),
        TS_CODES.UNKNOWN_NAME,
        [unknown, noMember],
        linked(library),
      );
  });

  it('takes the member itself and a read outside the enum', () => {
    gives(program('import { p }', 'enum E { p = 3, u = p + 1 }'), OVERRIDE, 8);
    gives(program('import { p as a }', 'enum E { p = 3 }', 'E.p + a'), OVERRIDE, 107);
  });

  it('takes the type of the name', () => {
    for (const library of [OVERRIDE, UNIFORM]) {
      gives(program('import { p as a }', 'enum E { p = 3, u = 4 as typeof a }'), library, 8);
      gives(program('import * as l', 'enum E { p = 3, u = 4 satisfies typeof l.p }'), library, 8);
    }
  });
});

describe('an enum of a linked file with two declarations', () => {
  const TWO = 'export enum E { q = 3 }\nexport enum E { u = q + 7 }';

  it.each([
    ['by its name', TWO, 'import { E }', '', 'E.u + E.q', 17],
    ['of the module', TWO, 'import * as l', '', 'l.E.u + l.E.q', 17],
    ['in another enum', TWO, 'import { E }', 'enum F { r = E.u }', 'F.r', 14],
    [
      'beside an enum of its name',
      TWO,
      'import { E as H }',
      'enum E { q = 1 }\nenum E { u = q + 1 }',
      'H.u * 100 + E.u',
      1006,
    ],
    [
      'exported under another name',
      'enum E { q = 3 }\nenum E { u = 7 }\nexport { E as H }',
      'import { H }',
      'const E: i32 = 4;',
      'H.u + H.q * E',
      23,
    ],
  ])('reads each member %s', (_, library, names, head, value, want) => {
    gives(program(names, head, value), library, want);
  });
});
