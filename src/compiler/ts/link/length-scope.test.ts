// Verifies: Rule 3.9, Rule 6.5
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';

const D = '"use typeshade";\n';
const FILES: Readonly<Record<string, string>> = {
  '/w/lib.shade.ts': `${D}export const N = 5;
const H = 3;
export type Four = 4;
export type Both = 4;
export const Both = 5;
export type Row = array<f32, N>;
export namespace Q { export const C = 2; }
export enum P { A = 2, B = A + 1 }
export function k(): f32 { return 0.; }
export function h(): f32 { const H = 2; const xs: array<f32, H> = [1., 2.]; return xs[1]; }
export function top(): f32 { return f32(H); }
`,
  '/w/star.shade.ts': `${D}export * from "./lib.shade";\n`,
  '/w/plain.ts': 'export const N = 5;\nexport const T = true;\n',
};
const OPTIONS = {
  fileName: '/w/main.shade.ts',
  compile: { readDocument: (uri: string) => FILES[uri] },
};
const TWO = 'array<f32, N> = [1., 2.]';
const length = 'return f32(xs.length); }';

const PROGRAMS: Readonly<Record<string, readonly [body: string, value: number]>> = {
  'a constant of the body': [
    `export function f(): f32 { const N = 2; const xs: ${TWO}; ${length}`,
    2,
  ],
  'a constant of a block': [
    `export function f(): f32 { let r = 0.; { const N = 2; const xs: ${TWO}; r = f32(xs.length); } return r; }`,
    2,
  ],
  'a constant of a namespace': [
    `namespace Q { const N = 2; export function g(): f32 { const xs: ${TWO}; ${length} }
export function f(): f32 { return Q.g(); }`,
    2,
  ],
  'an import beside them': [
    `export function f(): f32 { const xs: array<f32, N> = [1., 2., 3., 4., 5.]; ${length}`,
    5,
  ],
};

describe('a length reads the value that its own place sees', () => {
  for (const from of ['./lib.shade', './star.shade', './plain'])
    it.each(Object.entries(PROGRAMS))(
      `%s, with an import of its name from ${from}`,
      (_n, [body, value]) => {
        const { result } = bothTake(`${D}import { N } from "${from}";\n${body}\n`, OPTIONS);
        expect(result.eval!('f')).toBe(value);
      },
    );

  it.each([
    [
      'a constant of the body',
      'export function f(): f32 { const C = 2; const xs: array<f32, C> = [1., 2.]; return xs[1] + k(); }',
    ],
    [
      'a constant of a namespace',
      'namespace Q { const C = 2; export function g(): f32 { const xs: array<f32, C> = [1., 2.]; return xs[1]; } }\nexport function f(): f32 { return Q.g() + k(); }',
    ],
    [
      'an alias of a number',
      'type C = 2;\nexport function f(): f32 { const xs: array<f32, C> = [1., 2.]; return xs[1] + k(); }',
    ],
  ])('%s, in a file that imports another name', (_name, body) => {
    const { result } = bothTake(`${D}import { k } from "./lib.shade";\n${body}\n`, OPTIONS);
    expect(result.eval!('f')).toBe(2);
  });

  it('a constant of a function of the imported file, beside two constants of its name', () => {
    const { result } = bothTake(
      `${D}import { h, top } from "./lib.shade";\nconst H = 4;\nexport function f(): f32 { return h() * 100. + top() * 10. + f32(H); }\n`,
      OPTIONS,
    );
    expect(result.eval!('f')).toBe(234);
  });

  it.each([
    ['import { Four } from "./lib.shade";', 'Four', 4],
    ['import * as lib from "./lib.shade";', 'lib.N', 5],
    ['import * as star from "./star.shade";', 'star.N', 5],
  ])('%s', (line, name, value) => {
    const body = `declare const u: uniform<array<vec4f, ${name}>>;\nexport function f(): f32 { return u[1].x; }`;
    const { result } = bothTake(`${D}${line}\n${body}\n`, OPTIONS);
    expect(result.wgsl).toContain(`array<vec4<f32>, ${value}>`);
  });

  const FIVE = '[1., 2., 3., 4., 5.]';
  it.each([
    [
      'a constant of a namespace, beside an import of its name',
      'import { N } from "./lib.shade";',
      'namespace Q { export const N = 2; }\nexport function f(): f32 { const xs: array<f32, Q.N> = [1., 2.]; return f32(xs.length) + f32(N); }',
      7,
    ],
    [
      'a constant of a namespace, beside a private name of the imported file',
      'import { top } from "./lib.shade";',
      'namespace Q { export const H = 2; }\nexport function f(): f32 { const xs: array<f32, Q.H> = [1., 2.]; return f32(xs.length) + top(); }',
      5,
    ],
    [
      'a constant of a namespace, beside an import that the program renames',
      'import { N as Z } from "./lib.shade";',
      'namespace Q { export const N = 2; }\nexport function f(): f32 { const xs: array<f32, Q.N> = [1., 2.]; return f32(xs.length) + f32(Z); }',
      7,
    ],
    [
      'a return type, which does not see the constants of its body',
      'import { N } from "./lib.shade";',
      `function g(): array<f32, N> { const N = 2.; return [N, 2., 3., 4., 5.]; }\nexport function f(): f32 { return f32(g().length); }`,
      5,
    ],
    [
      'a return type through an imported file, beside a constant of its body',
      'import * as l from "./lib.shade";',
      'function g(): array<f32, l.N> { const l = 2.; return [l, 2., 3., 4., 5.]; }\nexport function f(): f32 { return f32(g().length); }',
      5,
    ],
    [
      'a type parameter of the name of the constant',
      'import * as l from "./lib.shade";',
      `function g<N>(a: N): N { const xs: array<f32, l.N> = ${FIVE}; const b: N = a; return b; }\nexport function f(): f32 { return g<f32>(4.); }`,
      4,
    ],
    [
      'a member of an enum, beside a constant of the name that it reads',
      'import { P } from "./lib.shade";',
      'const A = 10;\nexport function f(): f32 { const xs: array<f32, P.B> = [1., 2., 3.]; return f32(P.B) + f32(A) + f32(xs.length); }',
      16,
    ],
  ])('%s', (_name, line, body, value) => {
    expect(bothTake(`${D}${line}\n${body}\n`, OPTIONS).result.eval!('f')).toBe(value);
  });

  it('a namespace that hides an imported file', () => {
    const { result } = bothTake(
      `${D}import * as l from "./lib.shade";
namespace Q {
  namespace l { export const C = 2; }
  export function g(): f32 { const xs: array<f32, l.C> = [1., 2.]; return xs[1]; }
}
export function f(): f32 { return Q.g() + l.k(); }\n`,
      OPTIONS,
    );
    expect(result.eval!('f')).toBe(2);
  });

  it.each([
    ['import type * as l from "./lib.shade";', 'l.N', 'l'],
    ['import type { Q } from "./lib.shade";', 'Q.C', 'Q'],
  ])('%s brings no constant for a length (the owner, 2026-11-10)', (line, name, shown) => {
    const halves = bothHalves(
      `${D}${line}\nexport function f(xs: array<f32, ${name}>): f32 { return xs[0]; }\n`,
      OPTIONS,
    );
    expect(halves.compiler).toHaveLength(1);
    expect(halves.compiler[0]).toContain(`TS8022: "${shown}" is a type here, not a value`);
    expect(halves.editor).toEqual(halves.compiler);
  });

  it('a type-only import brings the type of an alias and of a member of an enum', () => {
    const line = 'import type * as l from "./lib.shade";\nimport type { P } from "./lib.shade";';
    const body =
      'export function f(): f32 { const a: array<f32, l.Four> = [1., 2., 3., 4.]; const b: array<f32, P.A> = [1., 2.]; return f32(a.length + b.length); }';
    expect(bothTake(`${D}${line}\n${body}\n`, OPTIONS).result.eval!('f')).toBe(6);
  });

  it.each([
    [
      'a parameter',
      'import { N } from "./lib.shade";\nfunction g(N: i32, xs: array<f32, N>): f32 { return xs[0]; }',
      'it is a parameter',
    ],
    [
      'a parameter that hides an imported file',
      'import * as l from "./lib.shade";\nfunction g(l: f32, xs: array<f32, l.N>): f32 { return xs[0] + l; }',
      'it names no value here',
    ],
    [
      'a boolean of a plain file',
      'import { T } from "./plain";\ndeclare const u: storage<array<vec4f, T>>;\nfunction g(): f32 { return u[0].x; }',
      'it is a bool',
    ],
    [
      'a type and a constant',
      'import { Both } from "./lib.shade";\nfunction g(xs: array<f32, Both>): f32 { return xs[0]; }',
      'it has two meanings',
    ],
  ])('%s is refused in both halves', (_name, body, reason) => {
    const halves = bothHalves(`${D}${body}\nexport function f(): f32 { return 1.; }\n`, OPTIONS);
    expect(halves.compiler.join()).toContain(reason);
    expect(halves.editor).toEqual(halves.compiler);
  });
});
