import { ScriptTarget } from 'typescript/ast';
import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../../../core/passes/opt/optimize.js';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { withSharedApi } from '../../program/session.js';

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

const valuesAt = (source: string): number[] => {
  const { result } = bothTake(source);
  return LEVELS.map((level) =>
    (
      compileModule(optimizeAt(result.module, level), { precision: 'f32' }).fns['t'] as () => number
    )(),
  );
};

const C = (members: string): string => `class C { v: f32 = 4.; ${members} }`;
const ID = 'm<T>(x: T): T { return x; }';
const WIDE = 'm<T extends f32 | u32 | i32>(x: T): f32 { return f32(x); }';

describe('a generic method is compiled once for each set of type arguments (Rule 8.9)', () => {
  it.each([
    [
      'a written type argument',
      C(`${ID} k(): f32 { return f32(this.m<u32>(u32(1))); }`),
      'new C().k()',
      1,
    ],
    ['an inferred type argument', C(`${ID} k(): f32 { return this.m(2.5); }`), 'new C().k()', 2.5],
    [
      'a call from outside, at three types',
      C(ID),
      'f32(new C().m<u32>(u32(1))) + new C().m(2.5) + f32(new C().m(i32(-3)))',
      0.5,
    ],
    ['a conversion of the parameter in the body', C(WIDE), 'new C().m(u32(3)) / 2.', 1.5],
    ['a written number', C(ID), 'new C().m(3) / 2', 1.5],
    ['a u32 past the i32 range', C(ID), 'f32(new C().m<u32>(4000000000))', 4000000000],
    [
      'a local typed as the parameter',
      C('m<T>(x: T): T { const y: T = x; return y; }'),
      'f32(new C().m(u32(5)))',
      5,
    ],
    [
      'an array of the parameter',
      C('m<T>(xs: array<T, 2>): T { return xs[1]; }'),
      'f32(new C().m(array<u32, 2>(u32(1), u32(2)))) + new C().m(array<f32, 2>(1., 2.5))',
      4.5,
    ],
    [
      'two type parameters',
      C('m<T, U>(b: bool, x: T, y: U, z: U): U { return b ? y : z; }'),
      'f32(new C().m(false, 1., u32(2), u32(3)))',
      3,
    ],
    [
      'an untyped parameter beside a generic one',
      C('m<T extends f32 | u32>(x: T, y): f32 { return f32(x) + f32(y); }'),
      'new C().m(u32(1), i32(-3)) + new C().m(1.5, u32(2))',
      1.5,
    ],
    [
      'a default beside a generic parameter',
      C('m<T extends f32 | u32>(x: T, y: f32 = 3.): f32 { return f32(x) + y; }'),
      'new C().m(u32(1)) + new C().m(u32(1), 1.)',
      6,
    ],
    [
      'an optional generic parameter',
      C('m<T>(x: T, y: T | undefined): T { return y === undefined ? x : y; }'),
      'new C().m(1.5, undefined) + new C().m(1.5, 2.)',
      3.5,
    ],
    [
      'a handed function',
      C('m<T>(g: (a: T) => T, x: T): T { return g(x); }'),
      'new C().m((a: f32) => a + 1., 1.) + f32(new C().m((a) => a, u32(4)))',
      6,
    ],
    [
      'an arrow function inside the method',
      C('m<T>(x: T): T { const g = (y: T): T => y; return g(x); }'),
      'f32(new C().m(u32(3))) + new C().m(1.5)',
      4.5,
    ],
    ['no written result', C('m<T>(x: T) { return x; }'), 'f32(new C().m(u32(3)))', 3],
    [
      'a method that writes its object',
      `${C('m<T extends f32 | u32>(x: T): void { this.v += f32(x); }')}\nfunction q(): f32 { const o = new C(); o.m(u32(1)); o.m(2.5); return o.v; }`,
      'q()',
      7.5,
    ],
    [
      'a recursive call at other types',
      C(
        'm<T extends f32 | u32>(x: T, n: i32): f32 { if (n <= 0) { return f32(x); } return this.m<f32>(f32(x) * 2., n - 1); }',
      ),
      'new C().m(u32(3), 2)',
      12,
    ],
    [
      'a type argument that a method of a generic class passes on',
      'class Box<T> { v: T; constructor(v: T) { this.v = v; } id<V>(x: V): V { return x; } g(): T { return this.id<T>(this.v); } get w(): T { return this.id<T>(this.v); } }',
      'f32(new Box<u32>(u32(3)).g()) + new Box<f32>(1.).w',
      4,
    ],
    [
      'a recursive call at the same types',
      C('m<T>(x: T, n: i32): T { if (n <= 0) { return x; } return this.m(x, n - 1); }'),
      'new C().m(1.5, 3)',
      1.5,
    ],
    [
      'a generic method that calls another one with its own parameter',
      C(`${ID} b<U>(x: U): U { return this.m<U>(x); }`),
      'f32(new C().b(u32(3))) + new C().b(1.5)',
      4.5,
    ],
    [
      'a caller whose own type parameter has the same name',
      `${C(ID)}\nfunction h<T extends f32 | i32>(x: T): f32 { return f32(new C().m(u32(2))) + f32(new C().m(x)); }`,
      'h(1.5) + h(i32(-1))',
      4.5,
    ],
    [
      'a handed function that names the type parameter of its caller',
      `${C('m<T>(g: (y: T) => f32, x: T): f32 { return g(x); }')}\nfunction h<T extends f32 | i32>(x: T): f32 { return new C().m((y: u32) => { const z: T = x; return f32(y) + f32(z); }, u32(2)); }`,
      'h(1.5) + h(i32(-1))',
      4.5,
    ],
    [
      'a static method, for each class that calls it',
      'class C { static K: f32 = 3.; static m<T extends f32 | u32>(x: T): f32 { return f32(x) + this.K; } }\nclass D extends C { static K: f32 = 9.; }',
      'C.m(u32(1)) + D.m(2.)',
      15,
    ],
    [
      'an inherited method, through this and super',
      'class B { h(): f32 { return 1.; } m<T extends f32 | u32>(x: T): f32 { return f32(x) + this.h(); } }\nclass C extends B { h(): f32 { return 10.; } k(): f32 { return this.m(u32(1)) + super.m(2.); } }',
      'new C().k() + new B().m(u32(1))',
      25,
    ],
    [
      'a static override that calls the method above it',
      'class B { static m<T>(x: T): T { return x; } }\nclass C extends B { static m<T>(x: T): T { return super.m<T>(x); } }',
      'C.m(2.) + f32(C.m(u32(1)))',
      3,
    ],
    [
      'an override that calls the method above it',
      'class B { m<T extends f32 | u32>(x: T): f32 { return f32(x); } }\nclass C extends B { m<U extends f32 | u32>(x: U): f32 { return super.m<U>(x) * 2.; } }',
      'new C().m(u32(3)) + new B().m(3.)',
      9,
    ],
    [
      'an implementation of an abstract generic method',
      'abstract class A { abstract m<T>(x: T): T; k(): f32 { return this.m(2.); } }\nclass C extends A { m<T>(x: T): T { return x; } }',
      'new C().k()',
      2,
    ],
    [
      'a generic method of a generic class',
      'class Box<T extends f32 | u32> { v: T; constructor(v: T) { this.v = v; } m<U extends f32 | u32>(x: U): f32 { const a: T = this.v; const b: U = x; return f32(a) + f32(b); } }',
      'new Box<u32>(u32(3)).m(1.5) + new Box<f32>(0.5).m(u32(2))',
      7,
    ],
    [
      'a type parameter that hides the one of its class',
      'class Box<T> { v: T; constructor(v: T) { this.v = v; } m<T>(x: T): T { return x; } }',
      'new Box<u32>(u32(3)).m(1.5)',
      1.5,
    ],
    [
      'an emitted name that another method has',
      C(`${WIDE} m_u32(): f32 { return 100.; }`),
      'new C().m(u32(1)) + new C().m_u32()',
      101,
    ],
    ['a method that nothing calls', C(ID), '1.', 1],
  ])('%s', (_, classes, call, want) => {
    const source = program(classes, call);
    expect(typeScriptValue(source)).toBe(want);
    expect(valuesAt(source)).toEqual([want, want, want]);
  });

  it('gives the call the type of its instance in the editor', () => {
    const halves = bothTake(
      program(C(`${ID} k(): f32 { const y = this.m(u32(1)); return f32(y); }`), 'new C().k()'),
    );
    expect(halves.hover('y = ')).toContain('const y: u32');
  });

  it('emits one function for each instance and none for the generic method', () => {
    const { result } = bothTake(
      program(C(ID), 'f32(new C().m(u32(1))) + f32(new C().m(u32(2))) + new C().m(2.5)'),
    );
    const names = result.module.funcs.map((f) => f.name).filter((n) => n.startsWith('C_m'));
    expect(names.sort()).toEqual(['C_m_f32', 'C_m_u32']);
  });
});

describe('what a call of a generic method refuses, in both halves', () => {
  it.each([
    [
      'the wrong number of type arguments',
      'TS8019',
      ID,
      'new C().m<f32, u32>(1.)',
      '"C.m" takes 1 type argument(s), got 2.',
    ],
    [
      'a call that does not say the type',
      'TS8002',
      'm<T>(x: f32): T { return x as T; }',
      'new C().m(1.)',
      'This call does not say what "T" is in "C.m". A type argument is read off an argument whose parameter is written as it, or as array<it, N>; write it instead, as "C.m<f32>(…)".',
    ],
    [
      'two arguments of two types for one parameter',
      'TS8003',
      'm<T>(x: T, y: T): T { return x; }',
      'new C().m(1., u32(1))',
      'Argument 2 of "C.m" type mismatch.',
    ],
    [
      'a result that has two readings',
      'TS8003',
      ID,
      'f32(new C().m<u32>(3000000000 | 0))',
      '"new C().m<u32>(3000000000 | 0)" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "f32()" does not say which value it means.',
    ],
  ])('%s', (_, code, method, call, sentence) => {
    bothRefuse(program(C(method), call), code, sentence);
  });
});

describe('a result with two readings through a receiver that names no class (Rule 5.1)', () => {
  const BASE = 'class B { v: f32 = 1.; m<T>(x: T): T { return x; } }';
  const TWO = (call: string): string =>
    `"${call}" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "f32()" does not say which value it means.`;

  it.each([
    [
      'super',
      'class C extends B { k(): f32 { return f32(super.m<u32>(3000000000 | 0)); } }',
      'new C().k()',
      'super.m<u32>(3000000000 | 0)',
    ],
    [
      'an array element',
      'function q(): f32 { const bs: array<B, 1> = [new B()]; return f32(bs[0].m<u32>(3000000000 | 0)); }',
      'q()',
      'bs[0].m<u32>(3000000000 | 0)',
    ],
    [
      'a conditional',
      'function q(): f32 { const a = new B(); const b = new B(); return f32((a.v > 0. ? a : b).m<u32>(3000000000 | 0)); }',
      'q()',
      '(a.v > 0. ? a : b).m<u32>(3000000000 | 0)',
    ],
  ])('is refused in both halves through %s', (_, use, call, shown) => {
    bothRefuse(program(`${BASE}\n${use}`, call), 'TS8003', TWO(shown));
  });

  it('is taken through super when the argument has one', () => {
    const source = program(
      `${BASE}\nclass C extends B { k(): f32 { return f32(super.m<u32>(u32(7))); } }`,
      'new C().k()',
    );
    expect(typeScriptValue(source)).toBe(7);
    expect(valuesAt(source)).toEqual([7, 7, 7]);
  });
});

const RUN_TIME = (type: string): string =>
  `"${type}.m" is compiled once for each set of types or functions its calls give it, in "${type}" or in a class below it, and an object typed "${type}" can be one of several classes, known only at run time. This is not supported yet: call it on an object typed as a class that nothing extends (Rule 8.9).`;
const HIERARCHY = `class B { v: f32 = 1.; ${WIDE} k(): f32 { return this.m(u32(1)); } }
class C extends B { m<T extends f32 | u32 | i32>(x: T): f32 { return f32(x) + 10.; } }`;

describe('a generic method on an object whose class is known only at run time (Rule 8.9)', () => {
  it('is refused in both halves through a base type', () => {
    bothRefuse(
      program(`${HIERARCHY}\nfunction f(b: B): f32 { return b.m(1.); }`, 'f(new C()) + f(new B())'),
      'TS8099',
      RUN_TIME('B'),
    );
  });

  it('is refused in both halves through an interface', () => {
    bothRefuse(
      program(
        `interface I { m<T>(x: T): T }\nclass C implements I { v: f32 = 1.; ${ID} }\nfunction f(i: I): f32 { return i.m(1.); }`,
        'f(new C())',
      ),
      'TS8099',
      RUN_TIME('I'),
    );
  });

  it('is refused in both halves for a method with an untyped parameter too', () => {
    bothRefuse(
      program(
        'interface I { m(x: f32): f32 }\nclass C implements I { v: f32 = 1.; m(x): f32 { return f32(x) + this.v; } }\nfunction f(i: I): f32 { return i.m(1.); }',
        'f(new C())',
      ),
      'TS8099',
      RUN_TIME('I'),
    );
  });

  it.each([
    ['a class', 'class B { m(x: f32): f32 { return 1.; } }\nclass C extends B {', 'b: B', 'B'],
    ['an interface', 'interface B { m(x: f32): f32 }\nclass C implements B {', 'b: B', 'B'],
  ])('is refused where only the class below %s has it', (_, above, param, type) => {
    bothRefuse(
      program(
        `${above} m<T extends f32 | u32>(x: T): f32 { const y: T = x; return f32(y); } }\nfunction f(${param}): f32 { return b.m(0.); }`,
        'f(new C())',
      ),
      'TS8099',
      RUN_TIME(type),
    );
  });

  it.each([
    [
      'on a new object',
      `${HIERARCHY}\nfunction f(b: B): f32 { return b.k(); }`,
      'new B().m(u32(2)) + f(new C())',
      13,
    ],
    [
      'through this, where the class below has a generic override',
      'class B { m(x: f32): f32 { return 1.; } k(): f32 { return this.m(3.); } }\nclass C extends B { m<T extends f32 | u32>(x: T): f32 { const y: T = x; return f32(y) + 1.; } }\nfunction f(b: B): f32 { return b.k(); }',
      'f(new B()) + 10. * f(new C())',
      41,
    ],
    [
      'whose type parameter nothing writes, through a base type',
      'class B { m(x: f32): f32 { return 1.; } }\nclass C extends B { m<T>(x: f32): f32 { return 2.; } }\nfunction f(b: B): f32 { return b.m(0.); }',
      'f(new B()) + 10. * f(new C())',
      21,
    ],
    [
      'whose type parameter nothing writes, through an interface',
      'interface I { m<T>(x: f32): f32 }\nclass C implements I { m<T>(x: f32): f32 { return x; } }\nclass D implements I { m<T>(x: f32): f32 { return x * 2.; } }\nfunction f(i: I): f32 { return i.m<u32>(2.); }',
      'f(new C()) + 10. * f(new D())',
      42,
    ],
  ])('compiles %s', (_, classes, call, want) => {
    const source = program(classes, call);
    expect(typeScriptValue(source)).toBe(want);
    expect(valuesAt(source)).toEqual([want, want, want]);
  });

  it('is called through this in a method that the tag picked', () => {
    const source = program(
      `${HIERARCHY}\nfunction f(b: B): f32 { return b.k(); }`,
      'f(new C()) + f(new B())',
    );
    expect(typeScriptValue(source)).toBe(12);
    expect(valuesAt(source)).toEqual([12, 12, 12]);
  });
});

describe('a method of a generic class reads the type arguments of its class (Rule 8.9)', () => {
  it.each([
    [
      'in a local type',
      'g(y): T { const x: T = this.v; return x; }',
      'f32(new Box<u32>(u32(3)).g(u32(1))) + new Box<f32>(1.).g(i32(1))',
    ],
    [
      'in a local type of a method that is not copied',
      'g(): T { const x: T = this.v; return x; }',
      'f32(new Box<u32>(u32(3)).g()) + new Box<f32>(1.).g()',
    ],
    [
      'in the type of a function it takes',
      'g(f: (x: T) => f32): f32 { return f(this.v); }',
      'new Box<u32>(u32(3)).g((x) => f32(x)) + new Box<f32>(1.).g((x) => x)',
    ],
  ])('%s', (_, method, call) => {
    const source = program(
      `class Box<T> { v: T; constructor(v: T) { this.v = v; } ${method} }`,
      call,
    );
    expect(typeScriptValue(source)).toBe(4);
    expect(valuesAt(source)).toEqual([4, 4, 4]);
  });
});

describe('a member reads the type parameters of the class that declares it (Rule 8.9)', () => {
  const ALIAS = 'type T = f32;\nclass B<T> { v: T; constructor(v: T) { this.v = v; } }';
  const below = (members: string): string => `${ALIAS}\nclass C extends B<u32> { ${members} }`;
  const SUPER = 'constructor() { super(u32(3)); }';

  it.each([
    [
      'a method of a subclass reads the type of the file',
      below(`${SUPER} own(): f32 { const t: T = 7; return f32(t / 2); }`),
      'new C().own()',
      3.5,
    ],
    [
      'a copied method of a subclass reads the type of the file',
      below(`${SUPER} own(x): f32 { const t: T = 7; return f32(t / 2) + f32(x); }`),
      'new C().own(u32(1))',
      4.5,
    ],
    [
      'a static method of a subclass reads the type of the file',
      below(`${SUPER} static own(): f32 { const t: T = 7; return f32(t / 2); }`),
      'C.own()',
      3.5,
    ],
    [
      'a constructor of a subclass reads the type of the file',
      below('w: f32; constructor() { super(u32(3)); const t: T = 7; this.w = f32(t / 2); }'),
      'new C().w',
      3.5,
    ],
    [
      'the signature of a subclass method reads the type of the file',
      below(`${SUPER} own(x: T): T { return x / 2; }`),
      'new C().own(7)',
      3.5,
    ],
    [
      'a field initializer of a base reads the type of the file',
      'class T { q: f32 = 5.; }\nclass P<U> { u: U; constructor(u: U) { this.u = u; } }\nclass B { w: f32 = new P<T>(new T()).u.q; }\nclass C<T> extends B { c: T; constructor(c: T) { super(); this.c = c; } }',
      'new C<f32>(1.).w',
      5,
    ],
    [
      'an inherited constructor reads the type argument of its class',
      'class B<T> { v: T; constructor(v: T) { const q: T = v; this.v = q; } }\nclass D<T> extends B<u32> { k(x: T): T { return x; } }',
      'f32(new D<f32>(u32(4)).v)',
      4,
    ],
    [
      'an inherited method reads the type argument of its class',
      'class B<T> { v: T; constructor(v: T) { this.v = v; } g(): T { const z: T = this.v; return z; } }\nclass C<T> extends B<u32> { w: T; constructor(w: T) { super(u32(3)); this.w = w; } }',
      'f32(new C<f32>(1.5).g()) + new C<f32>(1.5).w',
      4.5,
    ],
    [
      'an inner function that declares the same name does not make the method generic',
      'class C { m<T>(x: f32): f32 { const g = <T>(y: T): T => y; return g(x); } }',
      'new C().m(1.)',
      1,
    ],
  ])('%s', (_, classes, call, want) => {
    const source = program(classes, call);
    expect(typeScriptValue(source)).toBe(want);
    expect(valuesAt(source)).toEqual([want, want, want]);
  });
});

describe('a generic method that a program holds as a value (Rule 8.18)', () => {
  const HELD = 'class C { v: f32 = 4.; m<T>(x: T): T { return x; } }';
  const APPLY = 'function ap(g: (a: f32) => f32): f32 { return g(2.); }';

  it.each([
    ['is handed to a call', `${APPLY} function q(): f32 { const c = new C(); return ap(c.m); }`, 2],
    [
      'is kept in a variable',
      'function q(): f32 { const c = new C(); let g: (a: f32) => f32 = c.m; if (c.v > 3.) { g = (a) => a + 1.; } return g(2.); }',
      3,
    ],
  ])('%s', (_, use, want) => {
    const source = program(`${HELD}\n${use}`, 'q()');
    expect(typeScriptValue(source)).toBe(want);
    expect(valuesAt(source)).toEqual([want, want, want]);
  });
});
