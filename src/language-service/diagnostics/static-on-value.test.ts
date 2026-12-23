import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';

const USE = '"use typeshade";\n';
const A = `class A {
  static v: i32 = 3;
  static m(x: i32): i32 { return x; }
  static get g(): i32 { return 1; }
  w: i32 = 0;
}
`;
const field = (name: string, cls = 'A'): string =>
  `Unknown field "${name}" on ${cls}. It is static: read it on the class, ${cls}.${name}.`;

const noWayIn = (name: string, cls: string): string =>
  `Unknown field "${name}" on ${cls}. It is static, so a value of ${cls} does not have it.`;

const at = (source: string, code: string, sentence: string): string[] =>
  bothRefuse(source, code, sentence).result.diagnostics.map((d) =>
    source.slice(d.start, d.start + d.length),
  );

describe('a static member read on a value is one mistake in both halves (Rules 12.4 and 12.7, #1328)', () => {
  it.each([
    ['a static field', 'v', 'const a = new A(); return a.v;'],
    ['a static getter', 'g', 'const a = new A(); return a.g;'],
    ['a write of a static field', 'v', 'const a = new A(); a.v = 2; return 1;'],
  ])('%s', (_what, name, body) => {
    const source = `${USE}${A}export function f(x: i32): i32 { ${body} }\n`;
    expect(at(source, 'TS8022', field(name))).toEqual([name]);
  });

  it('a static field of an owner that a parameter shadows', () => {
    const source = `${USE}${A}function h(A: A): i32 { return A.v; }
export function f(x: i32): i32 { return h(new A()); }
`;
    expect(at(source, 'TS8022', noWayIn('v', 'A'))).toEqual(['v']);
  });

  it('a static field read on "this", and one of a base class', () => {
    const own = `${USE}class A { static v: i32 = 3; w: i32 = 0; r(): i32 { return this.v; } }
export function f(x: i32): i32 { return new A().r(); }
`;
    expect(at(own, 'TS8022', field('v'))).toEqual(['v']);
    const inherited = `${USE}${A}class B extends A { z: i32 = 0; }
export function f(x: i32): i32 { const b = new B(); return b.v; }
`;
    expect(
      at(inherited, 'TS8022', 'Unknown field "v" on B. It is static: read it on the class, A.v.'),
    ).toEqual(['v']);
  });

  it.each([
    [
      'a constant of another clause of the switch',
      `export function f(x: i32): i32 { const a = new A(); switch (x) {
  case 0: return a.v; case 1: const A = 2; return A; default: return 0; } }`,
    ],
    [
      'a parameter that takes a function',
      `class B extends A { z: i32 = 0; }
function h(A: (y: i32) => i32, b: B): i32 { return b.v + A(1); }
export function f(x: i32): i32 { return h((y) => y, new B()); }`,
    ],
  ])('names no read that %s hides', (what, body) => {
    const cls = what.startsWith('a parameter') ? 'B' : 'A';
    expect(at(`${USE}${A}${body}\n`, 'TS8022', noWayIn('v', cls))).toEqual(['v']);
  });

  it('names no read of a generic function, which is no value', () => {
    const source = `${USE}class A { static id<T>(y: T): T { return y; } w: i32 = 0; }
export function f(x: i32): i32 { const g = new A().id; return g(x); }
`;
    expect(at(source, 'TS8022', noWayIn('id', 'A'))).toEqual(['id']);
  });

  it('names no read that the file cannot write', () => {
    const inNamespace = `${USE}namespace N { export ${A}}
export function f(x: i32): i32 { const a = new N.A(); return a.v; }
`;
    expect(at(inNamespace, 'TS8022', noWayIn('v', 'N.A'))).toEqual(['v']);
    const main = `${USE}import { A as Z } from "./lib.shade.ts";
export function f(x: i32): i32 { const a = new Z(); return a.v; }
`;
    bothRefuse(main, 'TS8022', noWayIn('v', 'A'), {
      fileName: '/p/main.shade.ts',
      compile: {
        readDocument: (name) => (name === '/p/lib.shade.ts' ? `${USE}export ${A}` : undefined),
      },
    });
  });

  it.each([
    ['private', 'private static p: i32 = 4;'],
    ['protected', 'protected static p: i32 = 4;'],
    ['write-only', 'static set p(x: i32) {}'],
  ])('names no read of a %s member', (_what, declared) => {
    const source = `${USE}class A { ${declared} w: i32 = 0; }
export function f(x: i32): i32 { const a = new A(); return a.p; }
`;
    expect(bothHalves(source).compiler).toContain(`typeshade TS8022: ${noWayIn('p', 'A')}`);
  });

  it.each([
    [
      'a class of the namespace around',
      'namespace N { export class A { q: i32 = 1; } export function k(a: Al): i32 { return a.v; } }',
    ],
    [
      'a local declared below',
      'function k(a: Al): i32 { const y = a.v; const A: i32 = 1; return y + A; }',
    ],
  ])('names no read of a class that %s shadows', (_what, reader) => {
    const source = `${USE}${A}type Al = A;\n${reader}\nexport function f(x: i32): i32 { return x; }\n`;
    expect(bothHalves(source).compiler).toEqual([`typeshade TS8022: ${noWayIn('v', 'A')}`]);
  });

  it('two structs declared twice are two mistakes', () => {
    const { editor } = bothHalves(`${USE}interface S { v: i32; }
interface S { v: f32; }
interface T { v: i32; }
interface T { v: f32; }
export function f(x: i32): i32 { return x; }
`);
    expect(editor.filter((line) => line.startsWith('typeshade TS8023:'))).toHaveLength(2);
    expect(editor.filter((line) => line.startsWith('typescript 2717:'))).toHaveLength(0);
  });

  it('keeps the report of TypeScript where the compiler does not say that the member is static', () => {
    const { compiler, editor } = bothHalves(
      `${USE}${A}export function f(x: i32): i32 { const a = new A(); return a.v(); }\n`,
    );
    expect(compiler).toEqual(['typeshade TS8035: "A" has no method "v".']);
    expect(editor.filter((line) => line.startsWith('typescript 2576:'))).toHaveLength(1);
  });

  it('a static method', () => {
    const source = `${USE}${A}export function f(x: i32): i32 { const a = new A(); return a.m(x); }\n`;
    expect(at(source, 'TS8035', '"A.m" is static; call it on the class: A.m(...).')).toEqual([
      'a.m',
    ]);
  });

  it('a field no class has keeps its sentence', () => {
    const source = `${USE}${A}export function f(x: i32): i32 { const a = new A(); return a.zz; }\n`;
    expect(at(source, 'TS8022', 'Unknown field "zz" on A.')).toEqual(['zz']);
  });

  it('the member read on the class compiles', () => {
    const { result } = bothTake(
      `${USE}${A}export function f(x: i32): i32 { return A.v * 100 + A.m(x) * 10 + A.g; }\n`,
    );
    expect(result.eval('f', [5])).toBe(351);
  });
});

describe('a class beside an interface of its name is one mistake in both halves (Rule 12.4, #1328)', () => {
  const sentence =
    'Struct "S" is declared more than once. A class, an interface and a type alias are three ' +
    'spellings of one struct, not declarations that merge — TypeScript would merge two ' +
    'interfaces, and the merged layout would disagree with this one at every use site.';

  it.each([
    ['of another type', 'class S { v = 0; }'],
    ['of the same type', 'class S { v: i32 = 0; }'],
  ])('with a field %s', (_what, declared) => {
    const source = `${USE}interface S { v: i32; }
${declared}
export function f(x: i32): i32 { return x; }
`;
    expect(at(source, 'TS8023', sentence)).toEqual(['S']);
  });
});
