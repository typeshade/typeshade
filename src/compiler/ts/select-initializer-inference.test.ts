// Verifies: Rule 5.1 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';
import { compileModuleJs } from '../../core/cpu-codegen.js';

const PARAMS = 'c: boolean, n: i32, u: u32, y: f32, xs: array<f32, 8>';
const XS = [10, 11, 12, 13, 14, 15, 16, 17];

const program = (statements: string, ret = 'i32', head = ''): string => `"use typeshade";
${head}
export function f(${PARAMS}): ${ret} {
${statements}
}
`;

type Taken = ReturnType<typeof bothTake>;

const typeOf = (halves: Taken, name = 'a'): string | undefined =>
  halves.hover(`${name} =`)?.replace(/```ts\n|\n```/g, '');

const run = (halves: Taken, c: boolean): unknown => halves.result.eval('f', [c, 7, 5, 0.5, XS]);

const bothOracles = (halves: Taken, c: boolean, want: number): void => {
  expect(run(halves, c)).toBe(want);
  for (const make of [compileModule, compileModuleJs]) {
    expect(make(halves.result.module!).fns.f!(c, 7, 5, 0.5, XS), make.name).toBe(want);
  }
};

const SELECT = 'select(0, 1, c)';
const CONDITIONAL = 'c ? 0 : 1';

describe('Rule 5.1: a let or const initialized by a select or a conditional of integer-written values', () => {
  describe('takes its type from its uses, as a literal does', () => {
    it.each([
      [SELECT, 'select(0, 1, c)', 'c ? 1 : 0', [8, 7]],
      [CONDITIONAL, 'select(1, 0, c)', 'c ? 0 : 1', [7, 8]],
    ])('is an i32 beside an i32: let a = %s', (init, wgsl, glsl, [whenTrue, whenFalse]) => {
      const halves = bothTake(program(`let a = ${init};\nconst i: i32 = a;\nreturn i + n;`));
      expect(typeOf(halves)).toBe('let a: i32');
      expect(halves.result.wgsl).toContain(`let a = ${wgsl};`);
      expect(halves.result.glsl!.fragment).toContain(`int a = (${glsl});`);
      bothOracles(halves, true, whenTrue!);
      bothOracles(halves, false, whenFalse!);
    });

    it('is a u32 beside a u32', () => {
      const halves = bothTake(program(`let a = ${SELECT};\nconst k: u32 = a;\nreturn n + i32(k);`));
      expect(typeOf(halves)).toBe('let a: u32');
      expect(halves.result.wgsl).toContain('select(0u, 1u, c)');
      expect(halves.result.glsl!.fragment).toContain('uint a = (c ? 1u : 0u);');
      bothOracles(halves, true, 8);
      bothOracles(halves, false, 7);
    });

    it('is an i32 for a const too, in the hover and in the emit', () => {
      const halves = bothTake(program(`const a = ${SELECT};\nconst i: i32 = a;\nreturn i + n;`));
      expect(typeOf(halves, 'a')).toBe('const a: i32');
      expect(halves.result.wgsl).toContain('let a = select(0, 1, c);');
      bothOracles(halves, true, 8);
    });

    it('is an i32 where the arithmetic around the select is integer-written', () => {
      const halves = bothTake(program(`let a = ${SELECT} + 1;\nconst i: i32 = a;\nreturn i + n;`));
      expect(typeOf(halves)).toBe('let a: i32');
      expect(halves.result.wgsl).toContain('let a = (select(0, 1, c) + 1);');
      bothOracles(halves, true, 9);
      bothOracles(halves, false, 8);
    });

    it('is an i32 for a nested select', () => {
      const halves = bothTake(
        program('let a = select(0, select(1, 2, c), c);\nconst i: i32 = a;\nreturn i + n;'),
      );
      expect(typeOf(halves)).toBe('let a: i32');
      bothOracles(halves, true, 9);
      bothOracles(halves, false, 7);
    });

    it('is an i32 as a return, and as an index', () => {
      const asReturn = bothTake(program(`let a = ${SELECT};\nreturn a;`));
      expect(typeOf(asReturn)).toBe('let a: i32');
      bothOracles(asReturn, true, 1);
      const asIndex = bothTake(program(`let a = ${SELECT};\nreturn xs[a];`, 'f32'));
      expect(typeOf(asIndex)).toBe('let a: i32');
      bothOracles(asIndex, true, 11);
    });

    it('is an f32 where no use decides, and where only a float use stands', () => {
      const none = bothTake(program(`let a = ${SELECT};\nreturn n;`));
      expect(typeOf(none)).toBe('let a: f32');
      const float = bothTake(program(`let a = ${SELECT};\nreturn a * y;`, 'f32'));
      expect(typeOf(float)).toBe('let a: f32');
      bothOracles(float, true, 0.5);
    });

    it('is read in a use that precedes the deciding use', () => {
      const halves = bothTake(
        program(`let a = ${SELECT};\nlet m = a + 0;\nconst i: i32 = a;\nreturn i + m;`),
      );
      expect(typeOf(halves)).toBe('let a: i32');
      bothOracles(halves, true, 2);
    });
  });

  describe('a constant of no fixed type as an arm is read at the type of the let', () => {
    const K = 'const K = 8;';

    it.each([
      ['i32', 'const i: i32 = a;\nreturn i + n;', 15],
      ['u32', 'const i: u32 = a;\nreturn n + i32(i);', 15],
      ['f32', 'const x: f32 = a;\nreturn x;', 8],
    ])('in the same file, as an %s', (type, use, want) => {
      const halves = bothTake(
        program(`let a = select(K, 1, c);\n${use}`, type === 'f32' ? 'f32' : 'i32', K),
      );
      expect(typeOf(halves)).toBe(`let a: ${type}`);
      bothOracles(halves, false, want);
    });

    it.each([
      ['i32', 'const i: i32 = a;\nreturn i + n;', 10],
      ['u32', 'const i: u32 = a;\nreturn n + i32(i);', 10],
      ['f32', 'const x: f32 = a;\nreturn x;', 3],
    ])('in an imported file, as an %s', (type, use, want) => {
      const readDocument = (uri: string): string | undefined =>
        uri.includes('lib.shade') ? '"use typeshade";\nexport const K = 3;\n' : undefined;
      const main = `"use typeshade";
import { K } from "./lib.shade";
export function f(${PARAMS}): ${type === 'f32' ? 'f32' : 'i32'} {
let a = select(K, 1, c);
${use}
}
`;
      const halves = bothTake(main, { fileName: '/app/main.shade.ts', compile: { readDocument } });
      expect(typeOf(halves)).toBe(`let a: ${type}`);
      bothOracles(halves, false, want);
    });
  });

  describe('the arms', () => {
    it.each([
      ['a leading minus and parentheses', 'let a = select(-1, (2), c);', -1, 2],
      ['a conditional inside a select', 'let a = select(c ? 1 : 2, 3, c);', 2, 3],
      ['a select inside a conditional', 'let a = c ? (select(1, 2, c)) : -3;', -3, 2],
      ['an arm that is arithmetic', 'let a = select(1 + 2, 4 * 2, c);', 3, 8],
      ['an arm that is another let', 'let b = 4;\nlet a = select(b, 1, c);', 4, 1],
      [
        'an arm that is another select',
        'const b = select(5, 6, c);\nlet a = select(b, 1, c);',
        5,
        1,
      ],
    ])('takes %s', (_name, init, whenFalse, whenTrue) => {
      const halves = bothTake(program(`${init}\nconst i: i32 = a;\nreturn i;`));
      expect(typeOf(halves)).toBe('let a: i32');
      bothOracles(halves, false, whenFalse);
      bothOracles(halves, true, whenTrue);
    });
  });

  describe('is no integer-written value where an arm is not one', () => {
    it('keeps a float-written arm an f32', () => {
      const source = program(`let a = select(0, 1.5, c);\nconst i: i32 = a;\nreturn i;`);
      const halves = bothHalves(source);
      expect(halves.hover('a =')).toContain('let a: f32');
      expect(halves.compiler).toEqual(halves.editor);
      expect(halves.compiler).toHaveLength(1);
      expect(halves.compiler[0]).toContain('cannot let/const i i32 and f32');
    });

    it('keeps an arm with a written type, as it was', () => {
      const halves = bothTake(program(`let a = select(0, n, c);\nreturn a + n;`));
      expect(typeOf(halves)).toBe('let a: i32');
      const refused = bothHalves(program(`let a = select(0, n, c);\nconst x: f32 = a;\nreturn n;`));
      expect(refused.compiler).toEqual(refused.editor);
      expect(refused.compiler[0]).toContain('cannot let/const x f32 and i32');
    });

    it('keeps a conversion in an arm, as it was', () => {
      const halves = bothTake(program(`let a = select(i32(0), 1, c);\nreturn a + n;`));
      expect(typeOf(halves)).toBe('let a: i32');
    });

    it('keeps an arm that is a call, as it was', () => {
      const head = 'function one(): f32 { return 1.; }';
      const source = program(
        `let a = select(one(), 1, c);\nconst i: i32 = a;\nreturn i;`,
        'i32',
        head,
      );
      const halves = bothHalves(source);
      expect(halves.hover('a =')).toContain('let a: f32');
      expect(halves.compiler).toEqual(halves.editor);
      expect(halves.compiler[0]).toContain('cannot let/const i i32 and f32');
    });

    it('keeps a select with a typed arm in a position that states a type', () => {
      const halves = bothTake(program(`const a: i32 = select(0, 1, c);\nreturn a + n;`));
      expect(halves.hover('a:')).toContain('const a: i32');
    });
  });

  describe('every place a number reaches gives a select the type it gives a literal', () => {
    const HEAD = 'interface Q { id: u32; }\nfunction h(a: u32): u32 { return a; }';
    it.each([
      ['an arithmetic peer', 'let k = $;\nreturn u + k * 2;', 'u32', 'u32'],
      ['a comparison', 'let k = $;\nreturn k < n ? 1 : 2;', 'i32', 'i32'],
      ['an equality', 'let k = $;\nreturn k == u ? 1 : 2;', 'i32', 'u32'],
      ['a builtin argument beside a typed one', 'let k = $;\nreturn min(k, u);', 'u32', 'u32'],
      ['a vector constructor argument', 'let k = $;\nreturn vec3u(k, 1, 2).x;', 'u32', 'u32'],
      ['an arm of select', 'let k = $;\nreturn select(k, u, c);', 'u32', 'u32'],
      ['an arm of a conditional', 'let k = $;\nreturn c ? k : u;', 'u32', 'u32'],
      [
        'a field of an object literal',
        'let k = $;\nconst q: Q = { id: k };\nreturn q.id;',
        'u32',
        'u32',
      ],
      ['a bitwise operand beside a typed one', 'let k = $;\nreturn u & k;', 'u32', 'u32'],
      ['a shift target', 'let k = $;\nreturn u32(k << 2);', 'u32', 'i32'],
      ['an index', 'let k = $;\nreturn xs[k];', 'f32', 'i32'],
      [
        'a switch selector',
        'let k = $;\nswitch (k) { case 1: return u; default: return 0; }',
        'u32',
        'i32',
      ],
      ['an assignment from a typed value', 'let k = $;\nk = u;\nreturn k;', 'u32', 'u32'],
      ['a compound assignment', 'let k = $;\nk += u;\nreturn k;', 'u32', 'u32'],
      ['a return in a function with a declared result', 'let k = $;\nreturn k;', 'u32', 'u32'],
      ['an argument of a declared parameter', 'let k = $;\nreturn h(k);', 'u32', 'u32'],
      ['an array constructor element', 'let k = $;\nreturn array<u32, 2>(k, 2)[0];', 'u32', 'u32'],
      [
        'a loop counter that starts at it',
        'let k = $;\nlet s = 0.;\nfor (let j = k; j < 3; j++) {\ns += xs[j];\n}\nreturn s;',
        'f32',
        'i32',
      ],
      ['another such value', 'let m = 0;\nlet k = $;\nm = k;\nreturn u + m;', 'u32', 'u32'],
      ['a float use', 'let k = $;\nreturn k * y;', 'f32', 'f32'],
    ])('%s', (_place, template, ret, type) => {
      const typed = (init: string): Taken =>
        bothTake(program(template.replace('$', init), ret, HEAD));
      const literal = typed('0');
      expect(typeOf(literal, 'k')).toBe(`let k: ${type}`);
      for (const init of [SELECT, CONDITIONAL]) {
        const halves = typed(init);
        expect(typeOf(halves, 'k'), init).toBe(`let k: ${type}`);
      }
    });
  });

  describe('the refusals a literal gets', () => {
    const refusalsOf = (statements: string): readonly string[] => {
      const halves = bothHalves(program(statements));
      expect(halves.editor).toEqual(halves.compiler);
      return halves.compiler;
    };

    it.each([
      ['an i32 use beside a u32 use', 'const i: i32 = a;\nconst k: u32 = a;\nreturn i;'],
      ['an integer use beside a float use', 'const i: i32 = a;\nconst x = a * y;\nreturn i;'],
      ['an i32 initializer beside an f32 one', 'const i: i32 = a;\nconst x: f32 = a;\nreturn i;'],
    ])('%s is refused as it is for a literal', (_name, uses) => {
      const literal = refusalsOf(`let a = 0;\n${uses}`);
      expect(literal.length).toBeGreaterThan(0);
      expect(refusalsOf(`let a = ${SELECT};\n${uses}`)).toEqual(literal);
      expect(refusalsOf(`let a = ${CONDITIONAL};\n${uses}`)).toEqual(literal);
    });

    it('refuses a / over a select that its uses make an integer, naming its own initializer', () => {
      const literal = refusalsOf('let a = 8;\nconst i: i32 = a / 2;\nreturn i;');
      const select = refusalsOf('let a = select(4, 8, c);\nconst i: i32 = a / 2;\nreturn i;');
      expect(select).toEqual([
        literal[0]!.replace('"let a: i32 = 8"', '"let a: i32 = select(4, 8, c)"'),
      ]);
      bothRefuse(
        program('let a = select(4, 8, c);\nconst i: i32 = a / 2;\nreturn i;'),
        'TS8003',
        '"a" is an i32 where another line reads it, and no operand of "a / 2" has a declared type, so the "/" does not say which division it is. Write "let a: i32 = select(4, 8, c)" for the integer division.',
      );
    });

    it('divides as f32 where no use makes the select an integer', () => {
      const halves = bothTake(program('let a = select(4, 8, c);\nreturn a / 2;', 'f32'));
      expect(typeOf(halves)).toBe('let a: f32');
      bothOracles(halves, true, 4);
      bothOracles(halves, false, 2);
    });
  });

  describe('a list of select elements', () => {
    it('takes its element type from its uses', () => {
      const halves = bothTake(program(`const l = [${SELECT}, 2];\nreturn l[0] + n;`));
      expect(typeOf(halves, 'l')).toBe('const l: array<i32, 2>');
      bothOracles(halves, true, 8);
      const asU32 = bothTake(program(`const l = [${SELECT}, 2];\nreturn n + i32(l[1] + u);`));
      expect(typeOf(asU32, 'l')).toBe('const l: array<u32, 2>');
      bothOracles(asU32, true, 14);
    });

    it('is an f32 array where no use decides', () => {
      const halves = bothTake(program(`let l = [c ? 0 : 1, 2];\nl[0] = y;\nreturn l[1];`, 'f32'));
      expect(typeOf(halves, 'l')).toBe('let l: array<f32, 2>');
    });
  });

  describe('where it stays refused', () => {
    it("refuses a module variable, a static field and a class field, with today's sentences", () => {
      const tail = 'export function f(n: i32): i32 { return n; }';
      bothRefuse(
        `"use typeshade";\nlet m = select(0, 1, true);\n${tail}\n`,
        'TS8033',
        '"m" needs a constant initializer (a literal, a module const, arithmetic or a math builtin over those); "select(0, 1, true)" is not one. Assign it inside the entry.',
      );
      bothRefuse(
        `"use typeshade";\nlet m = true ? 0 : 1;\n${tail}\n`,
        'TS8033',
        '"m" needs a constant initializer (a literal, a module const, arithmetic or a math builtin over those); "true ? 0 : 1" is not one. Assign it inside the entry.',
      );
      bothRefuse(
        `"use typeshade";\nclass S { static v = select(0, 1, true); }\nexport function f(n: i32): i32 { S.v = n; return S.v; }\n`,
        'TS8033',
        '"S.v" needs a constant initializer (a literal, a module const, arithmetic or a math builtin over those); "select(0, 1, true)" is not one. Assign it inside the entry.',
      );
      bothRefuse(
        `"use typeshade";\nclass S { v = select(0, 1, true); }\n${tail}\n`,
        'TS8010',
        'Field "v" on "S" needs a type, which "select(0, 1, true)" does not name. Write "v: T = ...".',
      );
    });
  });

  describe('a list at module scope', () => {
    it('stays refused with a select element, with the sentence of a list that is no constant', () => {
      bothRefuse(
        '"use typeshade";\nconst L = [select(0, 1, true), 2];\nexport function f(n: i32): i32 { return L[0] + n; }\n',
        'TS8003',
        'Module const "L" must be constant: a literal, a whole earlier module const, a constructor over those, or arithmetic over those. It may call a math builtin over those, but not a declared function or a derivative, and it cannot read a resource, or take a component, field or element inside a larger expression.',
      );
    });
  });

  describe('a select that holds arithmetic over a group, a minus or a name, at a position that states a type', () => {
    it.each([
      [
        'a minus over a group, in a let',
        'let a = select(-(1 + 2), 3, c);\nconst i: i32 = a;\nreturn i + n;',
        10,
        4,
      ],
      [
        'a minus over a group, in a typed const',
        'const a: i32 = select(-(1 + 2), 3, c);\nreturn a + n;',
        10,
        4,
      ],
      [
        'a group, in a list',
        'const ys = [select(1 + 2, 1, c), 2];\nconst i: i32 = ys[0];\nreturn i + n;',
        8,
        10,
      ],
      [
        'arithmetic, in a list',
        'const ys = [select(0, 1, c) + 1, 2];\nconst i: i32 = ys[0];\nreturn i + n;',
        9,
        8,
      ],
    ])('compiles as the literal form does: %s', (_name, statements, whenTrue, whenFalse) => {
      const halves = bothTake(program(statements));
      bothOracles(halves, true, whenTrue as number);
      bothOracles(halves, false, whenFalse as number);
    });

    it('gives the list the type of its uses in the hover', () => {
      const halves = bothTake(
        program('const ys = [select(0, 1, c) + 1, 2];\nconst i: i32 = ys[0];\nreturn i + n;'),
      );
      expect(typeOf(halves, 'ys')).toBe('const ys: array<i32, 2>');
    });
  });

  describe('a name that holds a number as an arm', () => {
    const PAIR = 'let b = 2;\nconst k: u32 = b;\n';
    it('refuses an i32 use beside a u32 name with the sentence of the literal form', () => {
      const literal = bothHalves(program(`${PAIR}let a = b;\nconst i: i32 = a;\nreturn i + n;`));
      const sentence =
        'Type mismatch: cannot let/const i i32 and u32 — WGSL has no implicit integer conversion. Cast one side: i32(…) or u32(…), e.g. a + i32(b).';
      expect(literal.compiler).toEqual([`typeshade TS8003: ${sentence}`]);
      bothRefuse(
        program(`${PAIR}let a = select(b, 1, c);\nconst i: i32 = a;\nreturn i + n;`),
        'TS8003',
        sentence,
      );
    });

    it('reads a module let as an f32 arm, as before, and makes no module let an i32', () => {
      bothRefuse(
        program('let a = select(m, 1, c);\nconst i: i32 = a;\nreturn i + n;', 'i32', 'let m = 2;'),
        'TS8003',
        'Type mismatch: cannot let/const i i32 and f32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).',
      );
    });

    it('reads a module const of no fixed type as an arm', () => {
      const halves = bothTake(
        program(
          'let a = select(m, 1, c);\nconst i: i32 = a;\nreturn i + n;',
          'i32',
          'const m = 2;',
        ),
      );
      expect(typeOf(halves)).toBe('let a: i32');
      bothOracles(halves, true, 8);
      bothOracles(halves, false, 9);
    });
  });

  describe('a u32 select that its arithmetic takes below zero', () => {
    it('wraps at run time, as WGSL does, where the literal form is refused for its range', () => {
      bothRefuse(
        program('let a = 1 - 2;\nconst k: u32 = a;\nreturn k;', 'u32'),
        'TS8003',
        'The value has to fit: -1 is outside u32, which holds 0 to 4294967295 (§13).',
      );
      const halves = bothTake(
        program('let a = select(0, 1, c) - 2;\nconst k: u32 = a;\nreturn k;', 'u32'),
      );
      expect(typeOf(halves)).toBe('let a: u32');
      expect(halves.result.wgsl).toContain('let a = (select(0u, 1u, c) - 2u);');
      bothOracles(halves, true, 4294967295);
      bothOracles(halves, false, 4294967294);
    });
  });

  describe('a list of a select or a conditional beside a float', () => {
    const LIST = 'TS8002';
    const refusal =
      '"const ys" takes its type from its list, whose elements must share one type: element 0 is an integer-written number and element 1 is f32. Declare the type: const ys: array<f32, 2> = [...].';

    it.each([['[select(0, 1, c), y]'], ['[c ? 0 : 1, 1.5]']])(
      'is refused as the literal list [0, 1.5] is (Rule 5.1): const ys = %s',
      (list) => {
        bothRefuse(program(`const ys = ${list};\nreturn ys[0] * y;`, 'f32'), LIST, refusal);
      },
    );
  });

  describe('a minus over a group, as the arm of a select that a u32 use decides', () => {
    it.each([
      ['select(-(1 + 2), 3, c)', '-3'],
      ['select(1 - 4, 3, c)', '-3'],
      ['select(-1, 3, c)', '-1'],
    ])('gives the fit sentence of the folded value: let a = %s', (init, folded) => {
      const halves = bothRefuse(
        program(`let a = ${init};\nconst k: u32 = a;\nreturn k;`, 'u32'),
        'TS8003',
        `The value has to fit: ${folded} is outside u32, which holds 0 to 4294967295 (§13).`,
      );
      expect(typeOf(halves)).toBe('let a: u32');
    });

    it('takes a double minus over a group, whose value fits', () => {
      const halves = bothTake(
        program('let a = select(-(-(1 + 2)), 3, c);\nconst k: u32 = a;\nreturn k;', 'u32'),
      );
      expect(typeOf(halves)).toBe('let a: u32');
      bothOracles(halves, true, 3);
      bothOracles(halves, false, 3);
    });
  });

  describe('a negative arm that reaches a u32 through arithmetic', () => {
    const FIT = 'The value has to fit: -1 is outside u32, which holds 0 to 4294967295 (§13).';
    const u32Program = (statements: string): string => program(statements, 'u32');

    it.each([
      ['let a = select(-1, 3, c) + 0;\nconst k: u32 = a;\nreturn k + u;'],
      ['let a = select(-1, 3, c) * 2;\nconst k: u32 = a;\nreturn k;'],
      ['let a = (c ? -1 : 3) + 0;\nconst k: u32 = a;\nreturn k;'],
      ['const k: u32 = select(-1, 3, c) + 0;\nreturn k;'],
      ['return select(-1, 3, c) + 0;'],
      ['return select(-1, 3, c);'],
      ['const zs: array<u32, 2> = [select(-1, 3, c), 1];\nreturn zs[0];'],
      ['const zs: array<u32, 2> = [(c ? -1 : 3) + 0, 1];\nreturn zs[0];'],
    ])('gets the fit sentence of Rule 5.4 in both halves: %s', (statements) => {
      bothRefuse(u32Program(statements), 'TS8003', FIT);
    });

    it('keeps the run-time wrap of arms that are not negative', () => {
      const halves = bothTake(
        u32Program('let a = select(1, 3, c) - 2;\nconst k: u32 = a;\nreturn k;'),
      );
      expect(typeOf(halves)).toBe('let a: u32');
    });
  });

  describe('an array layer of a texture builtin', () => {
    const shadow = (statements: string): string => `"use typeshade";
declare const shadowMap: texture_depth_2d_array;
declare const shadowSmp: sampler_comparison;
@fragment
export function fs(uv: location<0, vec2>, d: location<1, f32>): vec4 {
  const far = d > 30.;
${statements}
  return vec4(s);
}
`;
    it.each([
      ['a const select', 'const layer = select(0, 1, far);', 'const layer: i32'],
      ['a let select', 'let layer = select(0, 1, far);', 'let layer: i32'],
      ['a let conditional', 'let layer = far ? 1 : 0;', 'let layer: i32'],
    ])('takes %s as an i32', (_name, declaration, hover) => {
      const halves = bothTake(
        shadow(
          `  ${declaration}\n  const s = textureSampleCompareLevel(shadowMap, shadowSmp, uv, layer, 0.5);`,
        ),
      );
      expect(halves.hover('layer =')).toContain(hover);
    });
  });
});
