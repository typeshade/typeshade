// Verifies: Rule 3.2
import { ModuleKind } from 'typescript/sync';
import { ScriptTarget } from 'typescript/ast';
import { describe, expect, it } from 'bun:test';
import { withSharedApi } from './program/session.js';
import { NO_LIBRARY_WARNING, bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';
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
  new Function('exports', 'f32', 'vec2', js)(exports, Math.fround, (x: number, y: number) => ({
    x,
    y,
  }));
  return exports['h']!(5);
}

const program = (body: string): string => `"use typeshade"\n${body}\n`;
const h = (value: string): string => `export function h(x: f32): f32 { ${value} }`;
const fn = (name: string, value: string): string =>
  `export function ${name}(y: f32): f32 { return ${value}; }`;

const cases = (rows: Record<string, readonly [string, number]>): void => {
  for (const [title, [body, value]] of Object.entries(rows)) {
    it(title, () => {
      const source = program(body);
      expect(typescriptValue(source)).toBe(value);
      const { result } = bothTake(source, { allowedWarnings: [NO_LIBRARY_WARNING] });
      for (const level of LEVELS) {
        const cpu = compileModule(optimizeAt(result.module, level), { gpuStubs: true });
        expect(cpu.fns['h']!(5)).toBe(value);
      }
    });
  }
};

const nested = 'namespace A { export namespace N { export const K: f32 = 100.; } }';

describe('a constant of a nested namespace is read by its path (issue #2578, Rule 3.2)', () => {
  cases({
    'from outside': [`${nested}\n${h('return x * A.N.K;')}`, 500],
    'in parentheses': [`${nested}\n${h('return x * (A.N).K;')}`, 500],
    'written with a dot': [
      `namespace A.N { export const K: f32 = 100.; }\n${h('return x * A.N.K;')}`,
      500,
    ],
    'three levels down': [
      `namespace A { export namespace N { export namespace M { export const K: f32 = 100.; } } export ${h('return x * N.M.K;').slice(7)} }\n${h('return A.h(x);')}`,
      500,
    ],
    'as a vector and as an array': [
      `namespace A { export namespace N { export const V: vec2 = vec2(1., 10.); export const L: array<f32, 2> = [1., 7.]; } }\n${h('return x * A.N.V.y + A.N.L[1];')}`,
      57,
    ],
    'in the initializer of another constant and in a default argument': [
      `${nested}\nnamespace B { export const J: f32 = A.N.K * 2.; }\nfunction q(x: f32, y: f32 = A.N.K): f32 { return x * y; }\n${h('return q(x) + B.J;')}`,
      700,
    ],
    'as the bound of a loop': [
      `namespace A { export namespace N { export const K = 5; } }\n${h('let s = 0.; for (let i = 0; i < A.N.K; i++) { s += x; } return s;')}`,
      25,
    ],
    'next to a namespace of the file with the name of the nested one': [
      `namespace N { export const K: f32 = 1.; }\n${nested}\n${h('return x * A.N.K + N.K;')}`,
      501,
    ],
    'of a namespace merged with a class': [
      `namespace R { export class A { v: f32 = 1.; } export namespace A { export const z: f32 = 100.; } }\n${h('return x * R.A.z;')}`,
      500,
    ],
    'and a local object of the name of the namespace comes first': [
      `class Q { K: f32 = 7.; }\nclass W { N: Q = new Q(); }\n${nested}\n${h('const A = new W(); return x * A.N.K;')}`,
      35,
    ],
  });

  it('is no value when the namespace does not export it or does not have it', () => {
    for (const [member, name] of [
      ['const K: f32 = 1.; export const J: f32 = 2.;', 'K'],
      ['export const J: f32 = 2.;', 'Z'],
    ] as const) {
      const { compiler, editor } = bothHalves(
        program(
          `namespace A { export namespace N { ${member} } }\n${h(`return x * A.N.${name};`)}`,
        ),
      );
      expect(compiler).toEqual([
        'typeshade TS8022: "A.N" is a namespace, not a value: its values are its members, A.N.J.',
      ]);
      expect(editor).toEqual([...compiler]);
    }
  });

  it('keeps the guards on a number with no written type', () => {
    const { compiler, editor } = bothHalves(
      program(
        `namespace A { export namespace N { export const K = 5 & 3; } }\n${h('return f32(A.N.K / 2);')}`,
      ),
    );
    expect(compiler).toHaveLength(1);
    expect(compiler[0]).toStartWith('typeshade TS8003: "A.N.K" is an integer by its bit operator');
    expect(editor).toEqual([...compiler]);
  });

  it('cannot be assigned, whole or in part', () => {
    const inside = `export const K: f32 = 1.; export const L: array<f32, 2> = [1., 7.]; export const V: vec2 = vec2(1., 2.);`;
    const at = `namespace A { export namespace N { ${inside} } }\nnamespace N { ${inside} }`;
    for (const [write, named, last] of [
      ['A.N.K = 3.;', 'A.N.K', 'K'],
      ['A.N.K += 3.;', 'A.N.K', 'K'],
      ['(A.N).K = 3.;', '(A.N).K', 'K'],
      ['A.N.L[1] = 3.;', 'A.N.L', 'L'],
      ['A.N.L[i32(x)] += 3.;', 'A.N.L', 'L'],
      ['A.N.V.x = 3.;', 'A.N.V', 'V'],
      ['N.K = 3.;', 'N.K', 'K'],
      ['N.L[1] = 3.;', 'N.L', 'L'],
    ] as const) {
      const { compiler, editor } = bothHalves(program(`${at}\n${h(`${write} return x;`)}`));
      expect([write, ...compiler]).toEqual([
        write,
        `typeshade TS8005: Cannot assign to "${named}": it is a constant of a namespace. ` +
          `Declare a variable at the top level of the file, "let ${last} = ...", and assign that.`,
      ]);
      expect(editor).toContain(compiler[0]!);
    }
  });
});

describe('a function of a namespace is held as a value (issue #2578, Rule 8.18)', () => {
  const n = `namespace N { ${fn('k', 'y * 100.')} ${fn('j', 'y + 1.')} }`;
  const type = '(y: f32) => f32';
  cases({
    'in a variable with a type': [`${n}\n${h(`const g: ${type} = N.k; return g(x);`)}`, 500],
    'in a variable without one': [`${n}\n${h('const g = N.k; return g(x);')}`, 500],
    'chosen at run time': [
      `${n}\n${h(`const g: ${type} = x > 3. ? N.k : N.j; return g(x);`)}`,
      500,
    ],
    returned: [`${n}\nfunction pick(): ${type} { return N.k; }\n${h('return pick()(x);')}`, 500],
    'in a field': [
      `interface S { g: ${type}; }\n${n}\n${h('const s: S = { g: N.k }; return s.g(x);')}`,
      500,
    ],
    'handed to a function': [
      `function ap(g: ${type}, x: f32): f32 { return g(x); }\n${n}\n${h('return ap(N.k, x) + ap(N.j, x);')}`,
      506,
    ],
    'handed to an array method': [
      `${n}\n${h('const a: array<f32, 2> = [x, 2.]; const b = a.map(N.k); return b[0] + b[1];')}`,
      700,
    ],
    'from a nested namespace': [
      `namespace A { export ${n} }\n${h(`const g: ${type} = A.N.k; return g(x);`)}`,
      500,
    ],
    'as an arrow function of the namespace': [
      `namespace N { export const k = (y: f32): f32 => y * 100.; }\n${h(`const g: ${type} = N.k; return g(x);`)}`,
      500,
    ],
    'as an instance of a generic function': [
      `namespace N { export function k<T>(y: T): T { return y; } }\n${h(`const g: ${type} = N.k; return g(x);`)}`,
      5,
    ],
    'of the namespace and not of the file or of another namespace': [
      `function k(y: f32): f32 { return y + 1.; }\nnamespace M { ${fn('k', 'y + 2.')} }\n${n}\n${h(`const g: ${type} = N.k; const j: ${type} = M.k; return g(x) + j(x) + k(x);`)}`,
      513,
    ],
    'of a nested namespace that hides a class with a static function of the name': [
      `class C { static k(y: f32): f32 { return y * 100.; } }\nnamespace A { export namespace C { ${fn('k', 'y + 1.')} } export ${h(`const g: ${type} = C.k; return g(x);`).slice(7)} }\n${h('return A.h(x);')}`,
      6,
    ],
  });

  it('has one diagnostic when its body is refused', () => {
    for (const [declared, held] of [
      ['namespace N { export function k(y: f32) { return zz; } }', 'N.k'],
      ['function k(y: f32) { return zz; }', 'k'],
    ] as const) {
      const { compiler, editor } = bothHalves(
        program(`${declared}\n${h(`const g: ${type} = ${held}; return g(x);`)}`),
      );
      expect(compiler).toEqual(['typeshade TS8022: Unknown identifier "zz".']);
      expect(editor).toContain(compiler[0]!);
    }
  });

  it('has no second diagnostic when its parameter type is refused', () => {
    const { compiler, editor } = bothHalves(
      program(
        `namespace N { export function k(y: Zed): f32 { return 1.; } }\n${h(`const g: ${type} = N.k; return g(x);`)}`,
      ),
    );
    expect(compiler).toHaveLength(1);
    expect(compiler[0]).toContain('"Zed"');
    expect(editor.filter((d) => d.includes('TS8099'))).toEqual([]);
  });

  it('is called under the name that a const gives a generic one (issue #3339)', () => {
    const generic = 'namespace N { export function k<T>(y: T): T { return y; } }';
    for (const [declared, held] of [
      [generic, 'N.k'],
      [`namespace A { export ${generic} }`, 'A.N.k'],
    ] as const) {
      const { result } = bothTake(program(`${declared}\n${h(`const g = ${held}; return g(x);`)}`));
      expect(result.eval('h', [5])).toBe(5);
    }
  });

  it('is refused with the reason where a let holds a generic one', () => {
    bothRefuse(
      program(
        `namespace N { export function k<T>(y: T): T { return y; } }\n${h('let g = N.k; return x;')}`,
      ),
      'TS8099',
      '"N.k" is a function, and a shader has no function values: nothing at run time can hold ' +
        'one, return one or choose between two. Call it where its value is needed, "N.k(...)", ' +
        'or hand it to a parameter that takes a function (Rule 8.18).',
    );
    bothRefuse(
      program(
        `namespace A { export namespace N { export function k<T>(y: T): T { return y; } } }\n${h('let g = A.N.k; return x;')}`,
      ),
      'TS8099',
      '"A.N.k" is a function, and a shader has no function values: nothing at run time can hold ' +
        'one, return one or choose between two. Call it where its value is needed, "A.N.k(...)", ' +
        'or hand it to a parameter that takes a function (Rule 8.18).',
    );
  });
});
