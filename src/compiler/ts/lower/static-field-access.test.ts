// Verifies: Rule 3.2
import { ModuleKind } from 'typescript/sync';
import { ScriptTarget } from 'typescript/ast';
import { describe, expect, it } from 'bun:test';
import { withSharedApi } from '../program/session.js';
import {
  NO_LIBRARY_WARNING,
  bothHalves,
  bothRefuse,
  bothTake,
} from '../../../testing/both-halves.js';
import { LEVELS } from '../../../testing/direct-form.js';
import { compileModule } from '../../../core/oracle.js';
import { optimizeAt } from '../../../core/passes/opt/index.js';

type HostFn = (...args: number[]) => number;

const program = (body: string): string => `"use typeshade";\n${body}\n`;

function typescriptValue(source: string): number {
  const js = withSharedApi((api) =>
    api.transpileModule(source, {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  const exports: Record<string, HostFn> = {};
  new Function('exports', 'f32', 'i32', js)(exports, Math.fround, (v: number) => v | 0);
  return exports['h']!(5);
}

function agrees(body: string, value: number): void {
  const source = program(body);
  expect(typescriptValue(source)).toBe(value);
  const { result } = bothTake(source, { allowedWarnings: [NO_LIBRARY_WARNING] });
  for (const level of LEVELS) {
    expect(compileModule(optimizeAt(result.module, level)).fns['h']!(5)).toBe(value);
  }
}

const h = (body: string): string => `export function h(x: f32): f32 { ${body} }`;
const B = 'class B { static K: f32 = 7.; v: f32 = 0.; }';
const A = 'class A extends B { }';
const GETTER = 'static get K(): f32 { return 7.; } v: f32 = 0.;';

const rows: Record<string, readonly [string, number]> = {
  'an inherited static beside a constant of the file': [
    `${B}\n${A}\nconst A_K: f32 = 2.;\n${h('return A.K + A_K * 10.;')}`,
    27,
  ],
  'an inherited static beside a variable of the file': [
    `${B}\n${A}\nlet A_K: f32 = 2.;\n${h('A_K = 3.; return A.K + A_K * 10.;')}`,
    37,
  ],
  'an inherited static that the file writes': [
    `${B}\n${A}\nlet A_K: f32 = 2.;\n${h('B.K = 3.; return A.K + A_K * 10.;')}`,
    23,
  ],
  'a static of the base of a base, beside a constant for each class': [
    `class C { static K: f32 = 7.; v: f32 = 0.; }\nclass B extends C { }\n${A}\n` +
      `const A_K: f32 = 2.;\nconst B_K: f32 = 3.;\n${h('return A.K + B.K;')}`,
    14,
  ],
  'a static that "this" reads in a static function': [
    `${B}\nclass A extends B { static f(): f32 { return this.K; } }\nconst A_K: f32 = 2.;\n` +
      h('return A.f() + A_K;'),
    9,
  ],
  'a static of a generic base': [
    `class B<T> { static K: f32 = 7.; v: f32 = 0.; }\nclass A extends B<f32> { }\n` +
      `const A_K: f32 = 2.;\n${h('return A.K;')}`,
    7,
  ],
  'an inherited loop bound': [
    `class B { static N: i32 = 4; v: f32 = 0.; }\n${A}\nconst A_N: i32 = 2;\n` +
      h('let s = 0.; for (let i = 0; i < A.N; i++) { s += 1.; } return s;'),
    4,
  ],
  'a static getter beside a constant of the file': [
    `class A { ${GETTER} }\nconst A_K: f32 = 2.;\n${h('return A.K + A_K * 10.;')}`,
    27,
  ],
  'a static getter beside a constant of a nested namespace': [
    `class A_N { ${GETTER} }\n` +
      `namespace A { export namespace N { export const K: f32 = 2.; } }\n` +
      h('return A_N.K + A.N.K * 10.;'),
    27,
  ],
  'a static setter beside a variable of the file': [
    `class A { static w: f32 = 1.; static get K(): f32 { return A.w; } ` +
      `static set K(y: f32) { A.w = y; } v: f32 = 0.; }\nlet A_K: f32 = 2.;\n` +
      h('A.K = 9.; A.K += 1.; return A.w * 100. + A_K;'),
    1002,
  ],
  'an inherited static beside a member of an enum': [
    `${B}\nclass A_B extends B { }\nenum A { B_K = 3 }\n${h('return A_B.K + f32(A.B_K);')}`,
    10,
  ],
  'an inherited static of a class merged with a namespace': [
    `${B}\n${A}\nnamespace A { export const Q: f32 = 3.; }\nconst A_K: f32 = 1.;\n` +
      h('return A.K + A.Q;'),
    10,
  ],
  'a static of a class of a namespace beside a class of the file': [
    `namespace N { class A { static K: f32 = 7.; v: f32 = 0.; } export function f(): f32 { return A.K; } }\n` +
      `class B { static K: f32 = 2.; v: f32 = 0.; }\n${A}\n${h('return N.f() + A.K * 10.;')}`,
    27,
  ],
  'a static that "this" reads in an initializer, beside a class of the file': [
    `namespace N { class A { static K: f32 = 7.; static Z: f32 = this.K; v: f32 = 0.; } ` +
      `export function f(): f32 { return A.Z; } }\n` +
      `class A { static get K(): f32 { return 2.; } v: f32 = 0.; }\n` +
      h('return N.f() + A.K * 10.;'),
    27,
  ],
  'an inherited constant of a namespace merged with the base': [
    `class C { static Q: f32 = 9.; v: f32 = 0.; }\nclass B extends C { }\n` +
      `namespace B { export const Q: f32 = 3.; }\n${A}\n${h('return A.Q + C.Q * 10.;')}`,
    93,
  ],
  'a constant of a merged namespace that "this" and "super" read': [
    `class C { static Q: f32 = 9.; v: f32 = 0.; }\n` +
      `class B extends C { static f(): f32 { return this.Q; } }\n` +
      `namespace B { export const Q: f32 = 3.; }\n` +
      `class A extends B { static g(): f32 { return super.Q; } }\n` +
      h('return A.f() + A.g() * 10.;'),
    33,
  ],
  'an enum of the file beside a class of a namespace with its name': [
    `namespace N { class E { static Q: f32 = 4.; v: f32 = 0.; } ` +
      `export function f(): f32 { return E.Q; } }\nenum E { K = 3 }\n` +
      `const Z: f32 = f32(E.K) * 10.;\n${h('return f32(E.K) + N.f() + Z;')}`,
    37,
  ],
  'an inherited static inside a namespace': [
    `namespace N { ${B} ${A} export function f(): f32 { return A.K; } }\n` +
      `const A_K: f32 = 2.;\n${h('return N.f() + A_K * 10.;')}`,
    27,
  ],
  'a static that the file writes, beside a class of the file with its name': [
    `namespace N { class A { static K: f32 = 7.; static Z: f32 = this.K; v: f32 = 0.; } ` +
      `export function f(): f32 { A.Z += 1.; return A.Z; } }\n` +
      `class A { static get K(): f32 { return 2.; } v: f32 = 0.; }\n` +
      h('return N.f() + A.K * 10.;'),
    28,
  ],
  'a private static of two namespaces': [
    `namespace M { export class E { static Q: f32 = 1.; v: f32 = 0.; } }\n` +
      `namespace N { class E { static #K: f32 = 4.; static J: f32 = E.#K + this.#K; ` +
      `v: f32 = 0.; }\n` +
      `export function f(): f32 { return E.J; } }\n${h('return N.f();')}`,
    8,
  ],
  'a private static beside an inherited one of its name': [
    `${B}\nclass A extends B { static #K: f32 = 3.; static g(): f32 { return A.#K; } }\n` +
      h('return A.K + A.g() * 10.;'),
    37,
  ],
  'an inherited static beside a field of an instance': [
    `${B}\nclass A extends B { K: f32 = 1.; }\nconst A_K: f32 = 2.;\n${h('return A.K;')}`,
    7,
  ],
  'an enum after the namespace that is merged with it': [
    `namespace E { export const Q: f32 = 5.; }\nenum E { K = 3 }\n${h('return f32(E.K) + E.Q;')}`,
    8,
  ],
  'a class merged with a namespace in another block': [
    `namespace N { export class A { static K: f32 = 7.; v: f32 = 0.; } }\n` +
      `namespace N { export namespace A { export const Q: f32 = 3.; }\n` +
      `export function f(): f32 { return A.K + A.Q; } }\n${h('return N.f();')}`,
    10,
  ],
  'a static getter that overrides a static field (issue 2806)': [
    `${B}\nclass A extends B { static get K(): f32 { return 1.; } }\n${h('return A.K + B.K * 10.;')}`,
    71,
  ],
  'a static getter of a class between the reader and the field': [
    `class C { static K: f32 = 7.; v: f32 = 0.; }\n` +
      `class B extends C { static get K(): f32 { return 5.; } }\n${A}\n${h('return A.K;')}`,
    5,
  ],
};

describe('a static member is read from the class that declares it (issue 2698)', () => {
  for (const [title, [body, value]] of Object.entries(rows)) {
    it(title, () => agrees(body, value));
  }
});

describe('a member that nothing declares is no other declaration of its emitted name', () => {
  const refused: Record<string, readonly [string, string]> = {
    'a class': [
      `class A { v: f32 = 0.; }\nconst A_K: f32 = 2.;\n${h('return A.K;')}`,
      `"A" has no static field "K".`,
    ],
    'an enum': [
      `enum A { Q = 1 }\nconst A_K: f32 = 2.;\n${h('return f32(A.K);')}`,
      `"A" has no member "K".`,
    ],
    'a namespace': [
      `namespace A { export const Q: f32 = 1.; }\nconst A_K: f32 = 2.;\n${h('return A.K;')}`,
      `"A" is a namespace, not a value: its values are its members, A.Q.`,
    ],
  };
  for (const [title, [body, sentence]] of Object.entries(refused)) {
    it(`both halves refuse a read through ${title}`, () => {
      bothRefuse(program(body), 'TS8022', sentence);
    });
  }

  it('both halves refuse a write of an inherited static through the derived class', () => {
    bothRefuse(
      program(`${B}\n${A}\nlet A_K: f32 = 2.;\n${h('B.K = 1.; A.K += 1.; return A_K;')}`),
      'TS8005',
      '"A.K" is a static "B" declares, and assigning it through "A" would give "A" a copy of its ' +
        'own in TypeScript. Write "B.K".',
    );
  });

  it('the keyword of a static holds beside an enum with the name of its class', () => {
    const { compiler, editor } = bothHalves(
      program(
        'enum A { Z = 1 }\nnamespace N { class A { private static K: f32 = 7.; v: f32 = 0.; }\n' +
          `export function f(): f32 { return A.K; } }\n${h('return N.f();')}`,
      ),
    );
    expect(compiler).toEqual([
      'typeshade TS8035: "A.K" is private, so only the body of "A" may name it. Reach it through ' +
        'a public member of "A".',
    ]);
    expect(editor).toContain(compiler[0]!);
  });

  it('compile() names the class as written where a getter has no setter', () => {
    const { compiler } = bothHalves(
      program(
        'namespace N { class A { static get K(): f32 { return 1.; } v: f32 = 0.; }\n' +
          `export function f(): f32 { A.K = 2.; return 1.; } }\n${h('return N.f();')}`,
      ),
    );
    expect(compiler).toEqual([
      'typeshade TS8035: "A.K" has a getter and no setter, so it cannot be assigned. Declare ' +
        '"set K(value)" beside the getter.',
    ]);
  });

  it('both halves say that a readonly static of two namespaces cannot change', () => {
    bothRefuse(
      program(
        'namespace M { export class E { static Q: f32 = 1.; v: f32 = 0.; } }\n' +
          'namespace N { class E { static readonly K: f32 = 1.; v: f32 = 0.; }\n' +
          `export function f(): f32 { E.K = 3.; return 1.; } }\n${h('return N.f();')}`,
      ),
      'TS8005',
      'Cannot assign to "E.K" — it is static readonly.',
    );
  });
});

describe('a name of a namespace that reads a class or a function, beside a module value of its emitted name', () => {
  const A = 'class A { static K: f32 = 7.; v: f32 = 0.; }';
  const inside = (body: string): string => `namespace N { ${A} ${body} }`;

  it('reads and writes the static, not a component of the value', () => {
    const read = inside('export function f(): f32 { return A.K; }');
    agrees(`${read}\nconst N_A = 3.;\n${h('return N.f() + N_A;')}`, 10);
    agrees(`${read}\nlet N_A = 3.;\n${h('N_A += 1.; return N.f() + N_A;')}`, 11);
    const write = inside('export function f(): f32 { A.K = 9.; return A.K; }');
    agrees(`${write}\nlet N_A = 3.;\n${h('N_A += 1.; return N.f() + N_A;')}`, 13);
  });

  it('keeps a vector whose component has the name of the static', () => {
    for (const [declared, body, value, want] of [
      ['const N_A = vec3(1., 2., 3.);', 'return A.x;', 'N_A.y', 207],
      ['let N_A = vec3(1., 2., 3.);', 'A.x = 9.; return A.x;', 'N_A.x', 109],
    ] as const) {
      const { result } = bothTake(
        program(
          'namespace N { class A { static x: f32 = 7.; v: f32 = 0.; } ' +
            `export function f(): f32 { ${body} } }\n${declared}\n` +
            h(`${declared.startsWith('let') ? 'N_A.y = 2.; ' : ''}return N.f() + ${value} * 100.;`),
        ),
        { allowedWarnings: [NO_LIBRARY_WARNING] },
      );
      expect(result.eval('h', [5])).toBe(want);
    }
  });

  it('reads an inherited static, and holds a function', () => {
    agrees(
      `${inside('class B extends A {} export function f(): f32 { return B.K; }')}\nconst N_B = 3.;\n${h('return N.f() + N_B;')}`,
      10,
    );
    agrees(
      'namespace N { function g(y: f32): f32 { return y; } export function f(x: f32): f32 { ' +
        `const q: (y: f32) => f32 = g; return q(x); } }\nconst N_g = 1.;\n${h('return N.f(x) + N_g;')}`,
      6,
    );
  });
});
