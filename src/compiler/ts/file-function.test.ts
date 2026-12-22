// Verifies: Rule 3.2
import { ModuleKind } from 'typescript/sync';
import { ScriptTarget } from 'typescript/ast';
import { describe, expect, it } from 'bun:test';
import { withSharedApi } from './program/session.js';
import { NO_LIBRARY_WARNING, bothHalves, bothTake } from '../../testing/both-halves.js';
import { LEVELS } from '../../testing/direct-form.js';
import { compileModule } from '../../core/oracle.js';
import { optimizeAt } from '../../core/passes/opt/index.js';

function typescriptValue(source: string): number {
  const js = withSharedApi((api) =>
    api.transpileModule(source, {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  const exports: Record<string, (x: number) => number> = {};
  new Function('exports', 'f32', 'i32', js)(exports, Math.fround, (v: number) => v | 0);
  return exports['h']!(5);
}

const program = (body: string): string => `"use typeshade"\n${body}\n`;
const h = (value: string): string => `export function h(x: f32): f32 { ${value} }`;

function gives(body: string, value: number): void {
  const source = program(body);
  expect(typescriptValue(source)).toBe(value);
  const { result } = bothTake(source, { allowedWarnings: [NO_LIBRARY_WARNING] });
  for (const level of LEVELS) {
    const cpu = compileModule(optimizeAt(result.module, level), { gpuStubs: true });
    expect(cpu.fns['h']!(5)).toBe(value);
  }
}

function refuses(body: string, start: string): void {
  const { compiler, editor } = bothHalves(program(body));
  expect(compiler).toHaveLength(1);
  expect(compiler[0]).toStartWith(`typeshade TS8003: ${start}`);
  expect(editor).toEqual([...compiler]);
}

const member = (declaration: string): string => `namespace A { export ${declaration} }`;

describe('the result of a namespace function with no written type is no typed operand (issue #2580)', () => {
  for (const [result, body] of [
    ['bits of two literals', 'return 5 & 3;'],
    ['the complement of a literal', 'return ~0;'],
    ['a shift', 'return 7 << 1 >> 1;'],
    ['a length', 'const a = [1., 2., 3.]; return a.length;'],
    ['a constant with a written i32', 'const n: i32 = 7; return n;'],
  ] as const) {
    it(`refuses the division of ${result}, from outside and from inside`, () => {
      refuses(
        `${member(`function g() { ${body} }`)}\n${h('return f32(A.g() / 2);')}`,
        '"A.g()" is an integer by ',
      );
      refuses(
        `namespace A { export function g() { ${body} } export ${h('return f32(A.g() / 2);').slice(7)} }\n${h('return A.h(x);')}`,
        '"A.g()" is an integer by ',
      );
    });

    it(`refuses the division of ${result} that an arrow function gives`, () => {
      refuses(
        `${member(`const g = () => { ${body} };`)}\n${h('return f32(A.g() / 2);')}`,
        '"A.g()" is an integer by ',
      );
    });
  }

  it('refuses it through a nested namespace', () => {
    refuses(
      `namespace A { ${member('function g() { return 5 & 3; }').replace('namespace A', 'export namespace B')} }\n${h('return f32(A.B.g() / 2);')}`,
      '"A.B.g()" is an integer by its bit operator',
    );
  });

  it('refuses a value of two readings that an arrow function or a constant gives', () => {
    refuses(
      `${member('const g = () => 3000000000 | 0;')}\n${h('return f32(A.g());')}`,
      '"A.g()" is 3000000000 on its u32 bits and -1294967296 in TypeScript',
    );
    refuses(
      `${member('const g = 3000000000 | 0;')}\n${h('return f32(A.g);')}`,
      '"A.g" is 3000000000 on its u32 bits and -1294967296 in TypeScript',
    );
  });

  it('says what makes the integer where the position takes an f32', () => {
    refuses(
      `${member('function g() { return 5 & 3; }')}\n${h('return x * A.g();')}`,
      '"A.g()" is an integer by its bit operator, and this position takes an f32',
    );
  });

  it('refuses the division of what a generic function gives back', () => {
    refuses(
      `${member('function g<T>(a: T): T { return a; }')}\n${h('return f32(A.g(i32(7)) / 2);')}`,
      '"A.g(i32(7))" is an integer by inference',
    );
  });

  it('refuses the division through an imported namespace', () => {
    const { compiler, editor } = bothHalves(
      program(`import { A } from './b.shade';\n${h('return f32(A.g() / 2);')}`),
      {
        compile: {
          readDocument: (path) =>
            path.endsWith('b.shade.ts')
              ? program(
                  member('function g() { return 5 & 3; }').replace('namespace', 'export namespace'),
                )
              : undefined,
        },
      },
    );
    expect(compiler).toHaveLength(1);
    expect(compiler[0]).toStartWith('typeshade TS8003: "A.g()" is an integer by its bit operator');
    expect(editor).toEqual([...compiler]);
  });

  it('refuses a value of two readings that a call hands to a parameter with no written type', () => {
    refuses(
      `${member('const g = (y: number): f32 => f32(y);')}\n${h('return A.g(3000000000 | 0);')}`,
      '"y" is 3000000000 on its u32 bits and -1294967296 in TypeScript',
    );
  });
});

describe('a namespace function that says its result keeps its division (issue #2580)', () => {
  it('divides a written f32 as a float and a converted i32 as an integer', () => {
    gives(`${member('function g(): f32 { return 7.; }')}\n${h('return A.g() / 2.;')}`, 3.5);
    gives(`${member('function g(): i32 { return 6; }')}\n${h('return f32(A.g() / 2);')}`, 3);
    gives(`${member('function g() { return 7; }')}\n${h('return A.g() / 2;')}`, 3.5);
    gives(`${member('function g() { return 5 & 3; }')}\n${h('return f32(A.g()) / 2.;')}`, 0.5);
  });

  it('reads the function of the namespace next to a shift constant of the file', () => {
    gives(
      `const k = 1 << 3;\nnamespace A { function k(y: i32): i32 { return y * 2; } export function f(x: f32): f32 { let s = 0; for (let i = 0; i < k(2); i++) { s += i; } return f32(s); } }\n${h('return A.f(x);')}`,
      6,
    );
  });
});

describe('a namespace merged with another declaration has the same guards (issue #2580)', () => {
  for (const [kind, declaration] of [
    ['a class', 'class A { y: f32 = 1.; }'],
    ['a function', 'function A(): f32 { return 1.; }'],
    ['an enum', 'enum A { Q = 1 }'],
  ] as const) {
    it(`for ${kind}`, () => {
      refuses(
        `${declaration}\n${member('function g() { return 5 & 3; }')}\n${h('return f32(A.g() / 2);')}`,
        '"A.g()" is an integer by its bit operator',
      );
      refuses(
        `${declaration}\n${member('const g = 3000000000 | 0;')}\n${h('return f32(A.g);')}`,
        '"A.g" is 3000000000 on its u32 bits and -1294967296 in TypeScript',
      );
    });
  }
});

describe('a class and its namespace in two blocks of one namespace have the same guards (issue #2580)', () => {
  const outer = 'namespace R { export class A { y: f32 = 1.; } }';

  for (const [form, inner] of [
    ['a block', 'namespace R { export namespace A { export function g() { return 5 & 3; } } }'],
    ['a dotted name', 'namespace R.A { export function g() { return 5 & 3; } }'],
  ] as const) {
    it(`refuses the division of a function in ${form}`, () => {
      refuses(
        `${outer}\n${inner}\n${h('return f32(R.A.g() / 2);')}`,
        '"R.A.g()" is an integer by its bit operator',
      );
    });
  }

  it('refuses an arrow function of two readings', () => {
    refuses(
      `${outer}\nnamespace R.A { export const g = () => 3000000000 | 0; }\n${h('return f32(R.A.g());')}`,
      '"R.A.g()" is 3000000000 on its u32 bits and -1294967296 in TypeScript',
    );
  });
});

describe('a function with an overload signature keeps the readings of its body (issue #2580)', () => {
  const g = 'function g(): number;\nfunction g() { return 3000000000 | 0; }';

  for (const use of ['return f32(g());', 'return g() > 0 ? 1. : 2.;', 'return f32(g() >> 1);']) {
    it(`refuses ${use}`, () => {
      const { compiler, editor } = bothHalves(program(`${g}\n${h(use)}`));
      expect(compiler[0]).toContain('TS8003');
      expect(editor).toEqual([...compiler]);
    });
  }
});

describe('a member is read by its declaration and not by its spelling (issue #2580, Rule 3.2)', () => {
  const abs = 'return f32(Math.abs(A.g()));';

  it('next to a function of another namespace and of the file', () => {
    const typed = member('function g(): i32 { return 7; }');
    gives(`namespace B { export function g() { return 5 & 3; } }\n${typed}\n${h(abs)}`, 7);
    gives(`function g() { return 5 & 3; }\n${typed}\n${h(abs)}`, 7);
    gives(
      `namespace B { export function g() { return 5 & 3; } }\nfunction g(): i32 { return 7; }\n${h('return f32(Math.abs(g()));')}`,
      7,
    );
  });

  it('for a constant next to a function of the file', () => {
    gives(
      `function g() { return 5 & 3; }\n${member('const g: i32 = 7;')}\n${h('let s = 0; for (let i = 0; i < A.g; i++) { s += i; } return f32(s);')}`,
      21,
    );
  });

  it('for a function next to a shift constant of the file', () => {
    gives(
      `const k = 1 << 3;\n${member('function k(y: i32): i32 { return y * 2; }')}\n${h('let s = 0; for (let i = 0; i < A.k(2); i++) { s += i; } return f32(s);')}`,
      6,
    );
  });
});

describe('an element of an array of a namespace has the readings of its elements (issue #2580)', () => {
  it('takes a table of masks', () => {
    gives(
      `${member('const xs = [1 << 0, 1 << 1, 1 << 2];')}\n${h('let s = 0; for (let i = 0; i < 3; i++) { s += A.xs[i]; } return f32(s);')}`,
      7,
    );
    gives(`${member('const xs = [5 & 3, 7 & 7];')}\n${h('return f32(A.xs[1] + 1);')}`, 8);
  });

  it('takes an element through a local constant', () => {
    gives(
      `${member('const xs = [5 & 3, 7 & 7];')}\n${h('const ys = A.xs; return f32(ys[1]);')}`,
      7,
    );
  });

  it.each([
    [
      'a local variable that takes two lists of the namespace',
      'let ys = A.xs; if (x > 0.) { ys = A.ws; } return f32(ys[0] - ys[1]);',
      -8,
    ],
    [
      'the list of the namespace beside a local variable that takes another list',
      'let ys = A.xs; ys = [1 & 3, 6 & 7]; return f32(A.xs[1]);',
      7,
    ],
  ])('takes an element of %s', (_, body, value) => {
    gives(
      `${member('const xs = [5 & 3, 7 & 7]; export const ws = [1 & 1, 9 & 15];')}\n${h(body)}`,
      value,
    );
  });

  it('takes an element of a list that has two names in its namespace', () => {
    gives(
      `${member('const xs = [1 << 0, 7 & 7]; export const ys = xs;')}\n${h('const zs = A.ys; return f32(~zs[1]);')}`,
      -8,
    );
  });

  it('refuses an element of two readings through a local constant', () => {
    const { compiler, editor } = bothHalves(
      program(
        `${member('const xs = [3000000000 | 0, 3000000001 | 0];')}\n${h('const ys = A.xs; return f32(ys[1]);')}`,
      ),
    );
    expect(compiler[0]).toContain('TS8003');
    expect(editor).toEqual([...compiler]);
  });

  it.each([
    [
      'a second list',
      'const xs = [3000000000 | 0];',
      'let ys = A.xs; ys = [1 & 3]; return f32(~ys[0]);',
      '~ys[0]',
    ],
    [
      'a second list, divided',
      'const xs = [7 & 7];',
      'let ys = A.xs; ys = [5 & 3]; return f32(ys[0] / 2);',
      'ys[0]',
    ],
    [
      'the list of the namespace, second',
      'const xs = [7 & 7, 5 & 3];',
      'let ys = [1 & 3, 6 & 7]; if (x > 0.) { ys = A.xs; } return f32(ys[0] / 2);',
      'ys[0]',
    ],
  ])('refuses an element of a local variable that takes %s', (_, list, body, shown) => {
    refuses(
      `${member(list)}\n${h(body)}`,
      `The compiler cannot prove that the u32 bits and the TypeScript value of "${shown}" agree`,
    );
  });

  it('refuses an element of two readings', () => {
    refuses(
      `${member('const xs = [3000000000 | 0, 3000000001 | 0];')}\n${h('return f32(A.xs[1]);')}`,
      '"A.xs[1]" is 3000000000 on its u32 bits and -1294967296 in TypeScript',
    );
  });
});

describe('an object that a dotted call builds has one name (issue #2580, OD-5)', () => {
  const point = 'class P { v: f32 = 1.; }';

  it('takes the new object of a namespace function', () => {
    gives(
      `${point}\n${member('function mk(p: P): P { return new P(); }')}\n${h('const a = new P(); const b = A.mk(a); b.v = x; return a.v * 100. + b.v;')}`,
      105,
    );
  });

  it('takes it from a namespace merged with a class', () => {
    gives(
      `${point}\nclass N { q: f32 = 1.; }\nnamespace N { export function mk(p: P): P { return new P(); } }\n${h('const a = new P(); const b = N.mk(a); b.v = x; return a.v * 100. + b.v;')}`,
      105,
    );
  });

  it('still refuses a second name for an object that a namespace function gives back', () => {
    const { compiler, editor } = bothHalves(
      program(
        `${point}\n${member('function pick(a: P, b: P): P { return a.v > b.v ? a : b; }')}\n${h('const a = new P(); const b = new P(); const c = A.pick(a, b); c.v = x; return a.v + b.v;')}`,
      ),
    );
    expect(compiler.length).toBeGreaterThan(0);
    expect(compiler[0]).toContain('TS8099');
    expect(editor).toEqual([...compiler]);
  });
});
