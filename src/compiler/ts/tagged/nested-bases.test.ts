import { ScriptTarget } from 'typescript/ast';
import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../../core/passes/opt/optimize.js';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { withSharedApi } from '../program/session.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const program = (classes: string, call: string): string => `"use typeshade"
${classes}
export function t(): f32 { return ${call}; }
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(t(), 0., 0., 1.); }
`;

const typeScriptValue = (source: string): number => {
  const script = source
    .split('\n')
    .filter((line) => !line.startsWith('@fragment') && !line.startsWith('"use'))
    .join('\n')
    .replace('export ', '');
  const js = withSharedApi((api) =>
    api.transpileModule(script.replace(/array<[^>]*>/g, 'array'), {
      compilerOptions: { target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  const helpers =
    'const f32 = Math.fround, i32 = (x) => x | 0, u32 = (x) => x >>> 0, array = (...xs) => xs;\n';
  return new Function(`${helpers}${js}\nreturn t();`)() as number;
};

const undeclaredOrDoubleFields = (wgsl: string): string[] => {
  const structs = [...wgsl.matchAll(/^struct \w+ \{([^}]*)\}/gm)].map((m) =>
    [...m[1]!.matchAll(/(\w+)\s*:/g)].map((f) => f[1]!),
  );
  const declared = new Set(structs.flat());
  return [
    ...structs.flatMap((fields) => fields.filter((f, i) => fields.indexOf(f) !== i)),
    ...[...wgsl.matchAll(/\.([A-Za-z_]\w*)/g)]
      .map((m) => m[1]!)
      .filter((f) => !declared.has(f) && !/^[xyzwrgba]{1,4}$/.test(f)),
  ];
};

const valuesAt = (source: string): number[] => {
  const { result } = bothTake(source);
  expect(undeclaredOrDoubleFields(result.wgsl!)).toEqual([]);
  return LEVELS.map((level) =>
    (
      compileModule(optimizeAt(result.module, level), { precision: 'f32' }).fns['t'] as () => number
    )(),
  );
};

const THREE = `class B { v: f32 = 1.; q(): f32 { return 1.; } k(): f32 { return this.q(); } }
class C extends B { c: f32 = 5.; q(): f32 { return this.c + 2.; } }
class D extends C { w: f32 = 3.; q(): f32 { return this.c * 10. + this.w; } }
function f(b: B): f32 { return b.k(); }`;
const G = 'function g(c: C): f32 { return c.k(); }';

describe('a value keeps its class between two base types that both hold a tag (Rule 8.9)', () => {
  it.each([
    ['a method picked by the tag of the base', G, 'f(new C()) + g(new D()) * 1000.', 53007],
    [
      'a value typed as the middle class, passed as the base',
      'function h(c: C): f32 { return f(c); }',
      'h(new D()) + h(new C()) * 1000.',
      7053,
    ],
    [
      'a method called on such a value directly',
      'function p(b: B): f32 { return b.q(); }\nfunction h(c: C): f32 { return p(c); }',
      'h(new D()) + h(new C()) * 1000.',
      7053,
    ],
    [
      'an element of an array of the middle class',
      'function z(): f32 { const cs: array<C, 2> = [new C(), new D()]; let s = 0.; for (const c of cs) { s = s * 100. + f(c); } return s; }',
      'z()',
      753,
    ],
    [
      'a value that instanceof narrows to the middle class',
      `${G}\nfunction n(b: B): f32 { if (b instanceof C) { return g(b); } return 0.; }`,
      'n(new D()) + n(new C()) * 1000. + n(new B())',
      7053,
    ],
    [
      'a second instanceof on the narrowed value',
      `${G}\nfunction n(b: B): f32 { if (b instanceof C) { if (b instanceof D) { return b.w; } return 9.; } return 0.; }`,
      'n(new D()) + n(new C()) * 1000. + g(new D())',
      9056,
    ],
    [
      'a downcast to the middle class',
      'function n(b: B): f32 { return b instanceof C ? (b as C).k() : 0.; }',
      'n(new D()) + n(new C()) * 1000.',
      7053,
    ],
    [
      'an interface over the three classes',
      'interface I { q(): f32 }\nfunction i(x: I): f32 { return x.q(); }\nfunction h(c: C): f32 { return f(c) + i(c) * 100.; }',
      'h(new D()) + h(new C()) * 10000.',
      7075353,
    ],
  ])('%s', (_, functions, call, want) => {
    const source = program(
      `${functions.includes('interface I') ? THREE.replace('class B {', 'class B implements I {') : THREE}\n${functions}`,
      call,
    );
    expect(typeScriptValue(source)).toBe(want);
    expect(valuesAt(source)).toEqual([want, want, want]);
  });

  it('a method that writes a value typed as the base leaves its class', () => {
    const source = program(
      `class B { v: f32 = 1.; q(): f32 { return 1.; } set(x: f32): void { this.v = x; } }
class C extends B { q(): f32 { return 7.; } }
class D extends C { w: f32 = 3.; q(): f32 { return 70. + this.w; } set(x: f32): void { this.v = x * 3.; this.w = x; } }
function g(c: C): f32 { return c.q(); }
function z(): f32 { let b: B = new D(); b.set(2.); return b.q() + b.v * 1000.; }`,
      'z() + g(new D())',
    );
    expect(typeScriptValue(source)).toBe(6145);
    expect(valuesAt(source)).toEqual([6145, 6145, 6145]);
  });

  it('four levels, each of them typed somewhere', () => {
    const source = program(
      `class A { v: f32 = 1.; q(): f32 { return 1.; } k(): f32 { return this.q(); } }
class X extends A { q(): f32 { return 2.; } }
class B extends A { q(): f32 { return 3.; } }
class C extends B { q(): f32 { return 4.; } }
class D extends C { q(): f32 { return 5.; } }
function a(x: A): f32 { return x.k(); }
function b(x: B): f32 { return x.k() + a(x) * 10.; }
function c(x: C): f32 { return x.k() + b(x) * 10.; }`,
      'a(new X()) + a(new C()) * 10. + b(new C()) * 100. + c(new D()) * 10000.',
    );
    expect(typeScriptValue(source)).toBe(5554442);
    expect(valuesAt(source)).toEqual([5554442, 5554442, 5554442]);
  });

  it.each([
    [
      'a constructor above and below a class that keeps its tag',
      'class C { c: f32; constructor(c: f32) { this.c = c; } q(): f32 { return this.c; } }\nclass D extends C { w: f32; constructor(w: f32) { super(w + 1.); this.w = w; } q(): f32 { return this.w; } }\nfunction g(c: C): f32 { return c.q(); }',
      'g(new C(5.)) + g(new D(3.)) * 10.',
      35,
    ],
    [
      'an abstract class between a class of a contract and the class below it',
      'interface I { q(): f32 }\nclass B implements I { v: f32 = 1.; q(): f32 { return this.v; } }\nabstract class M extends B { m: f32 = 2.; }\nclass D extends M { d: f32 = 3.; q(): f32 { return this.m * 10. + this.d; } }\nfunction g(b: B): f32 { return b.q(); }\nfunction n(x: I): f32 { if (x instanceof B) { return g(x); } return 0.; }\nfunction m(x: I): f32 { return x instanceof M ? (x as M).m : 0.; }',
      'n(new B()) + n(new D()) * 100. + m(new D()) * 10000.',
      22301,
    ],
    [
      'a field an author named as the tag would name one',
      'class B { v: f32 = 1.; q(): f32 { return 1.; } }\nclass C extends B { D_w: f32 = 5.; q(): f32 { return 2.; } }\nclass D extends C { w: f32 = 3.; q(): f32 { return 3.; } }\nfunction g(c: C): f32 { return c.q() + c.D_w * 10.; }\nfunction n(b: B): f32 { return b instanceof C ? g(b) : 0.; }\nfunction w(b: B): f32 { return b instanceof D ? b.w * 10. + b.D_w : 0.; }',
      'n(new C()) + n(new D()) * 100. + w(new D()) * 10000.',
      355352,
    ],
    [
      'a class below with the same methods that a later instanceof tells apart',
      'class A { v: f32 = 1.; q(): f32 { return 1.; } }\nclass B extends A { b: f32 = 2.; q(): f32 { return 2.; } }\nclass C extends B { c: f32 = 3.; }\nfunction f(a: A): f32 { return a instanceof C ? a.c : a.q(); }\nfunction n(a: A): f32 { if (a instanceof B) { return f(a); } return 0.; }\nfunction h(b: B): f32 { return f(b); }',
      'n(new C()) + h(new C()) * 10. + h(new B()) * 100.',
      233,
    ],
    [
      'a contract with a field, passed as the contract above it',
      'interface I { q(): f32 }\ninterface J extends I { x: f32; r(): f32 }\nclass B implements J { x: f32 = 1.; q(): f32 { return this.x; } r(): f32 { return 2.; } }\nclass C extends B { y: f32 = 4.; q(): f32 { return this.y + this.x; } r(): f32 { return 5.; } }\nfunction i(x: I): f32 { return x.q(); }\nfunction j(x: J): f32 { return i(x) + x.r() * 10. + x.x; }\nfunction b(x: B): f32 { return j(x) + x.q() * 100.; }',
      'b(new B()) + b(new C()) * 1000.',
      556122,
    ],
  ])('%s', (_, classes, call, want) => {
    const source = program(classes, call);
    expect(typeScriptValue(source)).toBe(want);
    expect(valuesAt(source)).toEqual([want, want, want]);
  });
});

const PLAIN = `class B { v: f32 = 1.; q(): f32 { return 1.; } }
class C extends B { c: f32 = 5.; q(): f32 { return 2.; } }`;

describe('a class gets a tag only where its class is lost and then asked for (Rule 8.9)', () => {
  it('a field read after a cast leaves a class that a binding holds as it is', () => {
    const { result } = bothTake(
      program(
        `${PLAIN}
class D extends C { q(): f32 { return 3.; } }
declare const s: storage<array<C>, "read_write">;
function n(b: B): f32 { return b instanceof C ? (b as C).c : 0.; }
@compute([1]) export function cs(): void { s[0].c = n(new C()) + n(new D()) * 10.; }`,
        'n(new C()) + n(new D()) * 10.',
      ),
    );
    expect(result.wgsl).toContain('struct C {\n  v: f32,\n  c: f32,\n}');
  });

  it('a class that no value is upcast from does not count as a class a value can have', () => {
    const source = program(
      `${PLAIN}
class D extends C { w: f32 = 3.; }
class E extends C { q(): f32 { return 4.; } }
function g(c: C): f32 { return c.q(); }
function n(b: B): f32 { if (b instanceof C) { return g(b); } return 0.; }
function z(): f32 { let d: D = new D(); d.w = 8.; return g(d) + d.w; }`,
      'n(new C()) + z() * 10.',
    );
    expect(typeScriptValue(source)).toBe(102);
    expect(valuesAt(source)).toEqual([102, 102, 102]);
  });

  it.each([
    ['a setter', 'set s(x: f32) { this.v = x; }'],
    ['a method that returns "this"', 'me(): this { return this; }'],
  ])('a class with %s cannot keep it, and is refused', (_, member) => {
    const classes = (read: string): string => `interface I { q(): f32 }
class C implements I { v: f32 = 1.; q(): f32 { return this.v; } ${member} }
class D extends C { q(): f32 { return 7.; } }
function n(x: I): f32 { return x instanceof C ? ${read} : 0.; }`;
    bothRefuse(
      program(classes('(x as C).q()'), 'n(new C()) + n(new D()) * 100.'),
      'TS8099',
      'A value typed "C" can hold a "D" here, and its class is asked for at run time. "C" or a class below it has a setter, a method that returns "this" or a method that takes a function, so the value cannot keep its class yet. Keep the value typed "I" where its class is asked for (Rule 8.9).',
    );
    const kept = program(classes('x.v + x.q() * 10.'), 'n(new C()) + n(new D()) * 100.');
    expect(typeScriptValue(kept)).toBe(7111);
    expect(valuesAt(kept)).toEqual([7111, 7111, 7111]);
  });
});

const HELD = `class B { v: f32 = 1.; q(): f32 { return 1.; } }
class C extends B { c: f32 = 5.; q(): f32 { return 2.; } }
class D extends C { q(): f32 { return 3.; } }
declare const u: uniform<C>;
`;
const narrowed = (body: string): string =>
  `function n(b: B): f32 { if (b instanceof C) { ${body} } return 0.; }`;
const ASKS = 'function g(c: C): f32 { return c.q(); }\n';

describe('a class that a binding holds stays plain while no lost class is asked for (Rule 8.9)', () => {
  it.each([
    ['a local that only has its fields read', `${ASKS}${narrowed('const c = b; return c.c;')}`, 7],
    [
      'a parameter that only has its fields read',
      `${ASKS}function h(c: C): f32 { return c.c * 2.; }\nfunction i(c: C): f32 { const d = c; return h(d) + d.v; }\n${narrowed('return i(b);')}`,
      13,
    ],
    ['a call that keeps the type of the base', `${ASKS}${narrowed('return b.q() + 2.;')}`, 7],
    [
      'the edit that the refusal names',
      `${ASKS.replace('c: C', 'c: B')}${narrowed('return g(b);')}`,
      5,
    ],
  ])('%s', (_, functions, want) => {
    const source = program(HELD + functions, 'n(new D()) + g(new C())');
    expect(typeScriptValue(source.replace(/^declare.*$/m, ''))).toBe(want);
    expect(valuesAt(source)).toEqual([want, want, want]);
  });

  it('a class below that never becomes the base type', () => {
    const source = program(`${HELD}${ASKS}${narrowed('return g(b);')}`, 'n(new C()) + new D().q()');
    expect(typeScriptValue(source.replace(/^declare.*$/m, ''))).toBe(5);
    expect(valuesAt(source)).toEqual([5, 5, 5]);
  });

  it.each([
    ['passed to a function that asks for its class', `${ASKS}${narrowed('return g(b);')}`],
    [
      'read again in an arrow function',
      `function ap(f: () => f32): f32 { return f(); }\n${narrowed('const c = b; return ap(() => c.q()) + c.c;')}`,
    ],
    [
      'given back by a function',
      `function id(c: C): C { return c; }\n${narrowed('return id(b).q();')}`,
    ],
  ])('a value %s is refused, with the edit that compiles', (_, functions) => {
    bothRefuse(
      program(HELD + functions, 'n(new D())'),
      'TS8002',
      '"C" is held by the binding "u", and a value of a class with subclasses carries a tag and the fields of each subclass, which have no host layout. "C" has a tag here because a value typed "B" becomes a "C", and a call or a test then asks for its class. Keep that value typed "B" in each place that takes it (a local, a parameter, a result, a field, a list), or pass or store the field that you read in its place.',
    );
  });
});

const STORED = `declare const s: storage<array<B>, "read">;
class B { v: f32 = 1.; q(): f32 { return this.v; } }
class C extends B { c: f32 = 5.; }
class D extends C { q(): f32 { return 9.; } }
class U { z: f32 = 0.; k(b: B): f32 { return b.v; } static k2(b: B): f32 { return b.v; } }
export function use(): f32 { return s[0].q(); }
`;
const twice = 'j(new D()) + j(new C()) * 100.';
const withoutBinding = (source: string): string =>
  source.replace(/^declare.*$/m, '').replace(/^export function use.*$/m, '');

describe('a value that only has its fields read is followed through (Rule 8.9)', () => {
  it.each([
    ['a method', 'function j(c: C): f32 { return new U().k(c) + c.q(); }'],
    ['a static method', 'function j(c: C): f32 { return U.k2(c) + c.q(); }'],
    [
      'an arrow function',
      'const k = (b: B): f32 => b.v;\nfunction j(c: C): f32 { return k(c) + c.q(); }',
    ],
    [
      'the result of a function',
      'function up(c: C): B { return c; }\nfunction j(c: C): f32 { return up(c).v + c.q(); }',
    ],
    [
      'a conditional',
      'function j(c: C): f32 { const b: B = c.c > 0. ? c : new B(); return b.v + c.q(); }',
    ],
    ['an assignment', 'function j(c: C): f32 { let b: B = new B(); b = c; return b.v + c.q(); }'],
  ])('%s', (_, functions) => {
    const source = program(STORED + functions, twice);
    expect(typeScriptValue(withoutBinding(source))).toBe(210);
    expect(valuesAt(source)).toEqual([210, 210, 210]);
  });

  it.each([
    [
      'a method that a class below overrides',
      'class W extends U { k(b: B): f32 { return b.q(); } }\nfunction j(c: C): f32 { return new W().k(c) + c.q(); }',
    ],
    [
      'a method of an object literal behind a contract',
      'interface K { k(b: B): f32 }\nfunction h(k: K, c: C): f32 { return k.k(c); }\nfunction j(c: C): f32 { return h({ k(b: B): f32 { return b.q(); } }, c) + c.q(); }',
    ],
    [
      'a function that is handed on',
      'function up(c: C): B { return c; }\nfunction ap(f: (c: C) => B, c: C): f32 { return f(c).q(); }\nfunction j(c: C): f32 { return up(c).v + ap(up, c) + c.q(); }',
    ],
    ['an assignment', 'function j(c: C): f32 { let b: B = new B(); b = c; return b.q() + c.q(); }'],
  ])('and %s that asks for the class is refused', (_, functions) => {
    bothRefuse(
      program(STORED + functions, twice),
      'TS8002',
      '"B" is held by the binding "s", and a value of a class with subclasses carries a tag and the fields of each subclass, which have no host layout. "B" has a tag here because a value typed "C" becomes a "B", and a call or a test then asks for its class. Keep that value typed "C" in each place that takes it (a local, a parameter, a result, a field, a list), or pass or store the field that you read in its place. A function that also takes a "B" can be generic: "<T extends B>".',
    );
  });

  it.each([
    [
      'the result of an overloaded function',
      'function up(c: C): B;\nfunction up(c: C, n: f32): B;\nfunction up(c: C, n: f32 = 0.): B { return c; }\nfunction j(c: C): f32 { return up(c).q() + c.q(); }',
    ],
    [
      'the result of a function of another block of the namespace',
      'namespace N { export function up(c: C): B { return c; } }\nnamespace N { export function g(c: C): f32 { return up(c).q(); } }\nfunction j(c: C): f32 { return N.g(c) + c.q(); }',
    ],
    [
      'an array method with the name of a method of the file',
      'class S { z: f32 = 0.; fill(b: B): f32 { return b.v; } }\nfunction j(c: C): f32 { const xs: array<B, 2> = [new B(), new B()]; xs.fill(c); return xs[0].q() + c.q(); }',
    ],
    [
      'a function of a nested namespace with the name of a method',
      'class U { z: f32 = 0.; k(b: B): f32 { return b.v; } }\nnamespace N { export namespace M { export function k(b: B): f32 { return b.q(); } } }\nfunction j(c: C): f32 { return N.M.k(c) + c.q(); }',
    ],
  ])('%s keeps the class', (_, functions) => {
    const source = program(
      `class B { v: f32 = 1.; q(): f32 { return this.v; } }
class C extends B { c: f32 = 5.; }
class D extends C { q(): f32 { return 9.; } }
${functions}`,
      twice,
    );
    expect(valuesAt(source)).toEqual([218, 218, 218]);
  });

  it.each([
    [
      'a struct field',
      'interface H { b: B }\nfunction j(c: C): f32 { const h: H = { b: c }; return h.b.v + c.q(); }',
      'interface H { b: C }\nfunction j(c: C): f32 { const h: H = { b: c }; return h.b.v + c.q(); }',
      'interface H { b: f32 }\nfunction j(c: C): f32 { const h: H = { b: c.v }; return h.b + c.q(); }',
    ],
    [
      'a list',
      'function j(c: C): f32 { const xs: array<B, 1> = [c]; return xs[0].v + c.q(); }',
      'function j(c: C): f32 { const xs: array<C, 1> = [c]; return xs[0].v + c.q(); }',
      'function j(c: C): f32 { const xs: array<f32, 2> = [c.v, new B().v]; return xs[0] + c.q(); }',
    ],
  ])(
    '%s that holds the value is refused, and both edits compile (issue 2764)',
    (_, held, ...edits) => {
      bothRefuse(
        program(STORED + held, twice),
        'TS8002',
        '"B" is held by the binding "s", and a value of a class with subclasses carries a tag and the fields of each subclass, which have no host layout. "B" has a tag here because a value typed "C" becomes a "B", and a call or a test then asks for its class. Keep that value typed "C" in each place that takes it (a local, a parameter, a result, a field, a list), or pass or store the field that you read in its place. A function that also takes a "B" can be generic: "<T extends B>".',
      );
      for (const edit of edits) {
        const source = program(STORED + edit, twice);
        expect(typeScriptValue(withoutBinding(source))).toBe(210);
        expect(valuesAt(source)).toEqual([210, 210, 210]);
      }
    },
  );

  it('a method of a class in a namespace is followed too', () => {
    const inNamespace = `${STORED}namespace N { export class V<T> { z: f32 = 0.; k(b: B): f32 { return b.v; } } }
`;
    for (const made of ['return new N.V<f32>().k(c)', 'const n = new N.V<f32>(); return n.k(c)'])
      expect(
        valuesAt(program(`${inNamespace}function j(c: C): f32 { ${made} + c.q(); }`, twice)),
      ).toEqual([210, 210, 210]);
  });

  it('the refusal names the value that loses its class, and a generic function takes both', () => {
    const three = `${STORED}class E extends B { e: f32 = 3.; }
function rd(e: E): f32 { const xs: array<B, 1> = [e]; return xs[0].v; }
`;
    const j = 'function j(c: C): f32 { return rd(new E()) + k(c) + k(new B()) * 0.; }';
    bothRefuse(
      program(`${three}function k(b: B): f32 { return b.q(); }\n${j}`, twice),
      'TS8002',
      '"B" is held by the binding "s", and a value of a class with subclasses carries a tag and the fields of each subclass, which have no host layout. "B" has a tag here because a value typed "C" becomes a "B", and a call or a test then asks for its class. Keep that value typed "C" in each place that takes it (a local, a parameter, a result, a field, a list), or pass or store the field that you read in its place. A function that also takes a "B" can be generic: "<T extends B>".',
    );
    const source = program(
      `${three}function k<T extends B>(b: T): f32 { return b.q(); }\n${j}`,
      twice,
    );
    expect(typeScriptValue(withoutBinding(source))).toBe(210);
    expect(valuesAt(source)).toEqual([210, 210, 210]);
  });

  it('a new object has its own class, whatever a value of its type can hold', () => {
    const source = program(
      `declare const s: storage<array<B>, "read">;
class B { v: f32 = 1.; w: f32 = 2.; q(): f32 { return this.v; } }
class C extends B { c: f32 = 5.; }
class D extends C { d: f32 = 3.; q(): f32 { return this.d; } }
export function use(): f32 { return s[0].q(); }
function k(b: B): f32 { return b.q(); }
function y(c: C): f32 { return c.c; }
function z(d: D): f32 { return d.q() + y(d); }`,
      'k(new C()) + z(new D()) * 10.',
    );
    expect(typeScriptValue(withoutBinding(source))).toBe(81);
    expect(valuesAt(source)).toEqual([81, 81, 81]);
  });
});

describe('a constructor that calls super writes only the fields of its own struct (issue #3099, Rule 8.9)', () => {
  const SHAPES = `class Shape {
  constructor(public c: vec2f) {}
  d(p: vec2f): f32 { return length(p - this.c); }
}
class Circle extends Shape {
  constructor(c: vec2f, public r: f32) { super(c); }
  override d(p: vec2f): f32 { return length(p - this.c) - this.r; }
}
function cover(s: Shape, p: vec2f): f32 { return 1.0 - s.d(p); }`;
  const fieldsOf = (text: string, struct: string): string[] =>
    [
      ...new RegExp(`struct ${struct} \\{([^}]*)\\}`).exec(text)![1]!.matchAll(/(\w+)(?=[:;])/g),
    ].map((m) => m[1]!);
  const fieldsWritten = (text: string, struct: string): string[] => {
    const locals = [
      ...text.matchAll(
        new RegExp(`\\b${struct} (\\w+) =|var (\\w+)\\s*(?::|=) ?${struct}\\b`, 'g'),
      ),
    ].map((m) => m[1] ?? m[2]!);
    return locals.flatMap((name) =>
      [...text.matchAll(new RegExp(`\\b${name}\\.(\\w+)`, 'g'))].map((m) => m[1]!),
    );
  };

  it('in the WGSL and in the GLSL, where a derived object is handed to a base parameter', () => {
    const { result } = bothTake(`"use typeshade";
declare const u: uniform<vec4f>;
${SHAPES}
@fragment
export function fs(p: builtin<"position">): vec4f {
  return vec4f(cover(new Circle(u.xy, u.z), p.xy), cover(new Shape(u.zw), p.xy), 0.0, 1.0);
}
`);
    for (const text of [result.wgsl!, result.glsl!.fragment!]) {
      expect(fieldsOf(text, 'Circle')).toEqual(['c', 'r']);
      expect(fieldsWritten(text, 'Circle').filter((f) => !['c', 'r'].includes(f))).toEqual([]);
    }
  });

  it('and each call runs the method of the class of its object', () => {
    const { result } = bothTake(`"use typeshade";
${SHAPES}
export function t(): f32 { return cover(new Circle(vec2f(3., 4.), 2.), vec2f(0., 0.)) * 10. + cover(new Shape(vec2f(6., 8.)), vec2f(0., 0.)); }
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(t(), 0., 0., 1.); }
`);
    for (const level of LEVELS) {
      const { fns } = compileModule(optimizeAt(result.module, level), { precision: 'f32' });
      expect((fns['t'] as () => number)()).toBe(-29);
    }
  });
});
