import { describe, expect, it } from 'bun:test';
import { compile } from '../compile.js';
import { checkDocuments } from '../../../language-service/check.js';
import { bothRefuse, bothTake, type BothHalvesOptions } from '../../../testing/both-halves.js';

const USE = '"use typeshade";\n';
const MAIN = '/p/main.shade.ts';
const BOX = 'class Box<T> { v: T; constructor(v: T) { this.v = v; } }\n';

const importing = (files: Readonly<Record<string, string>>): BothHalvesOptions => ({
  fileName: MAIN,
  compile: { readDocument: (name) => files[name] },
});

const LIB = importing({
  '/p/lib.shade.ts': `${USE}export ${BOX}export interface Show<T> { show(): T; }
export function boxed(x: f32): f32 { return new Box<f32>(x).v; }
`,
});

const taken = (source: string, options: BothHalvesOptions = {}): unknown => {
  const { result } = bothTake(source, options);
  if (options.compile?.readDocument !== undefined) {
    const { readDocument } = options.compile;
    const checked = checkDocuments([{ path: MAIN, uri: MAIN, text: source }], { readDocument });
    expect(checked.diagnostics).toEqual([]);
  }
  return result.eval('f', [5]);
};

describe('a type names the declaration of its own scope, generic or not (Rules 3.2 and 3.9, #1228)', () => {
  it('a class of the file beside an imported generic class of its name, under an alias', () => {
    expect(
      taken(
        `${USE}import { Box as Other } from "./lib.shade.ts";
class Box { a: f32 = 2.; }
declare const u: uniform<Box>;
function scaled(x: f32): f32 { return x * u.a; }
export function f(x: f32): f32 {
  const b = new Other<f32>(x);
  const own: Box = new Box();
  return b.v * 10. + own.a;
}
`,
        LIB,
      ),
    ).toBe(52);
  });

  it('a class of the file beside a generic class that the program reaches with no import of it', () => {
    expect(
      taken(
        `${USE}import { boxed } from "./lib.shade.ts";
class Box { a: f32 = 2.; }
export function f(x: f32): f32 { const own: Box = new Box(); return boxed(x) * 10. + own.a; }
`,
        LIB,
      ),
    ).toBe(52);
  });

  it('two imported files of one stem, each with a generic class of the name', () => {
    const generic = (field: string, call: string): string =>
      `${USE}export class Lum<T> { ${field}: T; constructor(v: T) { this.${field} = v; } }
export function ${call}(x: f32): f32 { return new Lum<f32>(x).${field}; }
`;
    expect(
      taken(
        `${USE}import { g } from "./a/b.shade.ts";
import { h } from "./c/b.shade.ts";
class Lum { a: f32 = 2.; }
declare const u: uniform<Lum>;
function scaled(x: f32): f32 { return x * u.a; }
export function f(x: f32): f32 { const own: Lum = new Lum(); return g(x) * 100. + h(x) * 10. + own.a; }
`,
        importing({
          '/p/a/b.shade.ts': generic('v', 'g'),
          '/p/c/b.shade.ts': generic('w', 'h'),
        }),
      ),
    ).toBe(552);
  });

  it('an interface, a base class, a contract and a type argument', () => {
    expect(
      taken(
        `${USE}import { Box as Other, Show as OtherShow } from "./lib.shade.ts";
interface Show { show(): f32; }
class Box { a: f32 = 2.; }
class Wide extends Box { b: f32 = 3.; }
class Deep extends Other<f32> { constructor(v: f32) { super(v); } }
class Both implements OtherShow<f32>, Show { show(): f32 { return 4.; } }
class Holder { own = new Box(); other = new Other<f32>(1.); }
export function f(x: f32): f32 {
  const held = new Other<Box>(new Box());
  const h = new Holder();
  return new Wide().a + new Deep(x).v * 10. + new Both().show() * 100. + held.v.a * 1000. +
    (h.own.a + h.other.v) * 10000.;
}
`,
        LIB,
      ),
    ).toBe(32452);
  });

  it('a class of the file beside a generic class of a namespace', () => {
    expect(
      taken(`${USE}namespace N { export ${BOX}}
class Box { a: f32 = 2.; }
declare const u: uniform<Box>;
function scaled(x: f32): f32 { return x * u.a; }
export function f(x: f32): f32 {
  const b: N.Box<f32> = new N.Box<f32>(x);
  const own: Box = new Box();
  return b.v * 10. + own.a;
}
`),
    ).toBe(52);
  });

  it('a generic class of a namespace, inside it, beside one of the file', () => {
    expect(
      taken(`${USE}class Box<T> { w: T; q: f32; constructor(v: T) { this.w = v; this.q = 1.; } }
namespace N {
  export ${BOX}  export function g(x: f32): f32 { const b: Box<f32> = new Box<f32>(x); return b.v; }
}
export function f(x: f32): f32 { const b: Box<f32> = new Box<f32>(x); return (b.w + b.q) * 10. + N.g(x); }
`),
    ).toBe(65);
  });

  it.each([
    ['dotted', 'namespace A.B { ', ' }'],
    ['nested', 'namespace A { export namespace B { ', ' } }'],
  ])('a generic class of a namespace that %s blocks merge', (_form, open, close) => {
    expect(
      taken(`${USE}class Box { a: f32 = 2.; }
${open}export class Z { z: f32 = 1.; }${close}
${open}export ${BOX}${close}
${open}export function g(b: Box<f32>): f32 { return b.v; }${close}
declare const u: uniform<A.B.Box<f32>>;
function scaled(x: f32): f32 { return x * u.v; }
export function f(x: f32): f32 {
  const b: A.B.Box<f32> = { v: x };
  return A.B.g(b) * 10. + new Box().a;
}
`),
    ).toBe(52);
  });

  it('a type parameter shadows no class that is built or extended', () => {
    expect(
      taken(`${USE}${BOX}class D<Box> extends Box<f32> { constructor(v: f32) { super(v); } }
function made<Box>(y: Box): f32 { const z = new Box<f32>(3.); return z.v; }
export function f(x: f32): f32 { return new D<f32>(x).v * 10. + made<f32>(x); }
`),
    ).toBe(53);
  });

  it('a type parameter named like a generic class', () => {
    expect(
      taken(`${USE}${BOX}function same<Box>(x: Box): Box { return x; }
export function f(x: f32): f32 { return same<f32>(x) * 10. + new Box<f32>(2.).v; }
`),
    ).toBe(52);
  });

  it('a class whose name ends in the written name is another class', () => {
    bothRefuse(
      `${USE}class My_Box<T> { v: T; constructor(v: T) { this.v = v; } }
export function f(b: Box<f32>): f32 { return new My_Box<f32>(1.).v; }
`,
      'TS8002',
      'Unknown type "Box". Declare it in this file, or import it from another shader module.',
    );
  });

  it('a sentence about an imported generic class says the name the file writes', () => {
    bothRefuse(
      `${USE}import { Box as Other } from "./lib.shade.ts";
class Box { a: f32 = 2.; }
export function f(x: f32): f32 { return new Other(x).v + new Box().a; }
`,
      'TS8035',
      '"Other" is generic, and nothing in this file says what to build it at. A struct is one ' +
        'layout, so each set of type arguments is a struct of its own: write "new Other<f32>(…)" ' +
        'with the type you mean, the way TypeScript lets you write it.',
      LIB,
    );
    const { result } = bothTake(
      `${USE}import { Box as Other } from "./lib.shade.ts";
export function f(x: f32): f32 { return new Other<f32>(x).v; }
`,
      LIB,
    );
    expect(result.eval('f', [5])).toBe(5);
  });

  it('a base class is a value, so an interface of its name nearer to it does not hide it', () => {
    const { diagnostics } = compile(`${USE}class Box<T> { constructor(public v: T) {} }
namespace N {
  interface Box { w: f32; }
  export class D extends Box<f32> { constructor(v: f32) { super(v); } }
}
export function f(x: f32): f32 { return new N.D(x).v; }
`);
    expect(diagnostics.map((d) => d.code)).toEqual(['TS8014']);
  });
});
