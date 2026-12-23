import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';
import { takesAsTypeScript } from '../../../testing/typescript-value.js';
import { compileModule } from '../../../core/oracle.js';
import { TS_CODES } from '../codes.js';

const program = (head: string, value: string): string =>
  `"use typeshade";\n${head}\nexport function g(x: i32): i32 { return ${value} + x; }\n`;

const gives = (head: string, value: string, want: number): void => {
  takesAsTypeScript(program(head, value), 'g', [4], want);
};

describe('a name in the initializer of an enum member', () => {
  it.each([
    ['a constant with a type', 'const q: i32 = 1000;\nenum E { q = 3, u = q + 1 }', 8],
    ['a constant with no type', 'const q = 1000;\nenum E { q = 3, u = q + 1 }', 8],
    ['an f32 constant', 'const q: f32 = 1.5;\nenum E { q = 3, u = q + 1 }', 8],
    ['a boolean constant', 'const q = true;\nenum E { q = 3, u = q + 1 }', 8],
    ['a const enum', 'const q: i32 = 1000;\nconst enum E { q = 3, u = q + 1 }', 8],
    ['a function', 'function q(): i32 { return 5; }\nenum E { q = 3, u = q + 1 }', 8],
    ['another enum', 'enum q { a = 9 }\nenum E { q = 3, u = q + 1 }', 8],
    ['a constant of Math', 'const { PI } = Math;\nenum E { PI = 3, u = PI + 1 }', 8],
    ['a function of Math', 'const { max } = Math;\nenum E { max = 3, u = max + 1 }', 8],
    ['the name alone', 'const q: i32 = 1000;\nenum E { q = 3, r = q, u }', 8],
    ['operators', 'const q: i32 = 1000;\nenum E { q = 1, r = 4, u = (q | r) + (1 << q) }', 11],
    [
      'two names',
      'const q: i32 = 9;\nconst r: i32 = 8;\nenum E { q = 3, r = q * 2, u = r + q }',
      13,
    ],
  ])('reads the earlier member before %s of the file', (_, head, want) => {
    gives(head, 'E.u', want);
  });

  it('reads a member of an earlier declaration of the same enum', () => {
    gives('enum E { q = 3 }\nenum E { u = q + 1 }', 'E.u', 8);
    gives('const q: i32 = 1000;\nenum E { q = 3 }\nenum E { u = q + 1 }', 'E.u', 8);
    gives('const q: i32 = 1000;\nenum E { q = 3 }\nenum E { u = E.q + 1 }', 'E.u', 8);
  });

  it('reads the constant of the file where the enum has no member of that name', () => {
    gives('const q: i32 = 1000;\nenum F { q = 5 }\nenum E { u = q + 1 }', 'E.u', 1005);
    gives('const q: i32 = 1000;\nenum F { q = 5 }\nenum E { q = 3, u = F.q + 1 }', 'E.u', 10);
  });

  it('leaves the names of the declarations after the enum', () => {
    gives(
      'enum E { q = 3, u = q + 1 }\nconst q: i32 = 1000;\nconst k: i32 = q + 1;',
      'E.u + k',
      1009,
    );
    gives('enum E { q = 3, u = q + 1 }\nenum F { q = 10, u = q + 1 }', 'E.u * 100 + F.u', 415);
    gives(
      'const q: i32 = 1000;\nenum E { q = 3, u = q + 1 }\nconst q_2: i32 = 50;\nconst k: i32 = q_2 + 1;',
      'k + q_2',
      105,
    );
  });

  it('reads the member in a linked program', () => {
    const files: Record<string, string> = {
      'l.shade.ts':
        '"use typeshade";\nexport const q: i32 = 1000;\nexport enum E { q = 3, u = q + 1 }',
    };
    const { result } = bothTake(
      program("import { q, E } from './l.shade.ts';\nenum F { q = 20, u = E.u + q }", 'F.u + q'),
      { compile: { readDocument: (name) => files[name.replace('./', '')] } },
    );
    expect(compileModule(result.module).fns['g']!(4)).toBe(1028);
  });

  it.each([
    ['an alias', 'import { p as a }', 'enum E { p = 3, u = a + 1 }', 105],
    ['a member of the module', 'import * as l', 'enum E { p = 3, u = l.p + 1 }', 105],
    ['an alias beside a later member', 'import { p as a }', 'enum E { u = a + 1, p = 3 }', 105],
    ['an alias beside the member', 'import { p as a }', 'enum E { p = 3, u = p + a }', 107],
    ['the value of the member', 'import * as l', 'enum E { p = l.p, u = p }', 104],
    ['an enum', 'import { F as G }', 'enum E { F = 3, u = G.c + 1 }', 105],
  ])('reads a name of a linked file under a member of its name: %s', (_, names, head, want) => {
    const library = '"use typeshade";\nexport const p: i32 = 100;\nexport enum F { c = 100 }';
    const { result } = bothTake(program(`${names} from './l.shade.ts';\n${head}`, 'E.u'), {
      compile: { readDocument: (name) => (name.endsWith('l.shade.ts') ? library : undefined) },
    });
    expect(compileModule(result.module).fns['g']!(4)).toBe(want);
  });

  it('refuses a member that is not computed yet, whatever the file declares', () => {
    const sentence =
      `typeshade ${TS_CODES.TYPE_MISMATCH}: Enum member "E.u" needs a value this can compute: ` +
      `a whole number, or arithmetic over numbers and members declared before it.`;
    for (const [head, code] of [
      ['const q: i32 = 1000;\nenum E { u = q + 1, q = 3 }', 2651],
      ['enum E { u = q + 1, q = 3 }', 2651],
      ['const q: i32 = 1000;\nenum E { u = q + 1 }\nenum E { q = 3 }', 2651],
      ['const u: i32 = 1000;\nenum E { u = u + 1 }', 2565],
    ] as const) {
      const halves = bothHalves(program(head, 'E.u'));
      expect(halves.compiler, head).toEqual([sentence]);
      expect(halves.editor, head).toContain(sentence);
      expect(
        halves.editor.filter((line) => line.startsWith(`typescript ${code}:`)),
        head,
      ).toHaveLength(1);
    }
  });

  it('says one sentence when the earlier member is refused', () => {
    const halves = bothHalves(program('enum E { q = 1.5, u = q + 1 }', 'E.u'));
    const sentence =
      `typeshade ${TS_CODES.TYPE_MISMATCH}: Enum member "E.q" needs a value this can compute: ` +
      `a whole number, or arithmetic over numbers and members declared before it.`;
    expect(halves.compiler).toEqual([sentence]);
    expect(halves.editor).toEqual([sentence]);
  });
});
