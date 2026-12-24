import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';
import { hostFace } from './host-face.js';

const TYPES = `"use typeshade";
type P = { a: f32; b: f32 };
type Q = { inner: P };
let mm: f32 = 1.0;
`;

const CHANGING = `class C {
  k: f32 = 2.0;
  get y(): f32 {
    mm = 50.0;
    return this.k;
  }
  static w: f32 = 3.0;
  static still: f32 = 4.0;
}
function g(): f32 {
  C.w = 5.0;
  mm = mm + 1.0;
  return mm;
}
`;

const program = (decls: string, result = '1.0'): string => `${TYPES}${decls}
@fragment export function fs(x: location<0, f32>): vec4f {
  const p: P = { a: x, b: 3.0 };
  return vec4f(${result}, mm, 0.0, 1.0);
}
`;

const changing = (decls: string, result?: string): string => program(`${CHANGING}${decls}`, result);

const value = (decls: string, result: string, build = program): number => {
  const { result: compiled } = bothTake(build(decls, result));
  return (compiled.eval('fs', [2]) as number[])[0]!;
};

const afterPattern = (name: string, written: string, instead: string): string =>
  `The default of "${name}", "${written}", is not built only from literals, constants, ` +
  `uniforms, storage declared "read", constructors of built-in types and built-in math ` +
  `functions: that is not supported yet after the destructured parameter "{ y }", since the ` +
  `pattern is read before this default is computed. ${instead}`;

const bodyInstead = (written: string): string =>
  `Write "z?: f32", and start the body with "let zValue = z ?? ${written};".`;

describe('a default after a destructured parameter', () => {
  const places: readonly (readonly [string, (d: string) => string])[] = [
    ['a function', (d) => `function f({ y }: C, z: f32 = ${d}): f32 { return y + z; }`],
    ['a method', (d) => `class D { m({ y }: C, z: f32 = ${d}): f32 { return y + z; } }`],
    [
      'a constructor',
      (d) => `class D { q: f32; constructor({ y }: C, z: f32 = ${d}) { this.q = y + z; } }`,
    ],
    [
      'a local function',
      (d) => `function h(): f32 { function f({ y }: C, z: f32 = ${d}): f32 { return y + z; }
  return f(new C()); }`,
    ],
    [
      'a generic function',
      (d) => `function f<T>({ y }: C, t: T, z: f32 = ${d}): T { return t; }
function h(): f32 { return f(new C(), 1.0); }`,
    ],
  ];
  for (const [place, decls] of places)
    it(`is refused where it calls a function, in ${place}`, () => {
      bothRefuse(changing(decls('g()')), 'TS8020', afterPattern('z', 'g()', bodyInstead('g()')));
    });

  for (const written of ['mm', 'C.w', 'new C().k', 'Math.random()'])
    it(`is refused where it is ${written}`, () => {
      bothRefuse(
        changing(places[0]![1](written)),
        'TS8020',
        afterPattern('z', written, bodyInstead(written)),
      );
    });

  it('asks for the argument where the default is an object', () => {
    const declared = 'class Opt { q: f32 = 5.0; }';
    bothRefuse(
      changing(
        `${declared}\nfunction f({ y }: C, o: Opt = new Opt()): f32 { o.q = y; return o.q; }`,
      ),
      'TS8020',
      afterPattern('o', 'new Opt()', 'Remove the default, and pass "o" at each call.'),
    );
    const passed = `${declared}
function f({ y }: C, o: Opt): f32 { o.q = y; return o.q; }`;
    expect(value(passed, 'f(new C(), new Opt())', changing)).toBe(2);
  });

  it('asks for the argument where a required parameter follows', () => {
    bothRefuse(
      changing('function f({ y }: C, z: f32 = g(), w: f32): f32 { return y + z + w; }'),
      'TS8020',
      afterPattern('z', 'g()', 'Remove the default, and pass "z" at each call.'),
    );
  });

  it('is computed after the pattern in the form that the sentence names', () => {
    const decls = `function f({ y }: C, z?: f32): f32 {
  let zValue = z ?? g();
  return y * 1000.0 + zValue;
}`;
    expect(value(decls, 'f(new C())', changing)).toBe(2051);
    expect(value(decls, 'f(new C(), 1.0)', changing)).toBe(2001);
  });

  it('is taken where it is a literal or a constant', () => {
    const decls = `const K: f32 = 6.0;
enum E { A, B }
namespace N { export const k: f32 = 4.0; }
function f(
  { y }: C,
  z: f32 = K * 2.0 + N.k + C.still,
  v: vec2f = vec2f(1.0, K),
  e: E = E.B,
  w: P = { a: 1.0, b: K },
): f32 { return y + z + v.y + w.b; }`;
    expect(value(decls, 'f(new C())', changing)).toBe(34);
  });
});

interface Rewrite {
  readonly name: string;
  readonly refused: string;
  readonly code: string;
  readonly sentence: string;
  readonly rewrite: string;
}

const REWRITES: readonly Rewrite[] = [
  {
    name: 'an optional parameter',
    refused: 'function f({ a }?: P): f32 { return 1.0; }',
    code: 'TS8020',
    sentence:
      'A destructured parameter that is optional, "{ a }", is not supported yet. Name the ' +
      'parameter, "p?: P", test it with "if (p !== undefined)", and destructure it there: ' +
      'let { a } = p;',
    rewrite:
      'function f(p?: P): f32 { if (p !== undefined) { let { a } = p; return a; } return 0.0; }',
  },
  {
    name: 'a parameter with a default',
    refused: 'function f({ a }: P = { a: 1.0, b: 2.0 }): f32 { return a; }',
    code: 'TS8020',
    sentence:
      'A destructured parameter with a default, "{ a }", is not supported yet. Name the ' +
      'parameter "p", keep its type and default, and destructure it in the body: ' +
      'let { a } = p;',
    rewrite: 'function f(p: P = { a: 1.0, b: 2.0 }): f32 { let { a } = p; return a; }',
  },
  {
    name: 'a pattern after an optional parameter',
    refused: 'function f(z?: f32, { a }: P): f32 { return a; }',
    code: 'TS8020',
    sentence:
      '"{ a }" is required and follows the optional parameter "z": a required parameter cannot ' +
      'follow an optional one (TypeScript\'s TS1016). Move it before "z".',
    rewrite: 'function f({ a }: P, z?: f32): f32 { return a; }',
  },
  {
    name: 'a function written as an argument',
    refused: `function h(k: (p: P) => f32): f32 { return k({ a: 1.0, b: 1.0 }); }
function f(): f32 { return h(({ a }) => a); }`,
    code: 'TS8020',
    sentence:
      'A parameter of a function written as an argument is a plain name, with no default, rest ' +
      'or destructuring. Name the parameter "p" and destructure it in the body: ' +
      'let { a } = p;',
    rewrite: `function h(k: (p: P) => f32): f32 { return k({ a: 1.0, b: 1.0 }); }
function f(): f32 { return h((p) => { let { a } = p; return a; }); }`,
  },
  {
    name: 'an arrow that a const with a function type holds',
    refused: 'const k: (p: P) => f32 = ({ a }) => a;',
    code: 'TS8020',
    sentence:
      'A parameter of an arrow function that a const with a function type holds is a plain ' +
      'name, with no default, rest or destructuring. Name the parameter "p2" and destructure ' +
      'it in the body: let { a } = p2;',
    rewrite: 'const k: (p: P) => f32 = (p2) => { let { a } = p2; return a; };',
  },
  {
    name: 'a part of an object that is written',
    refused: 'function f({ inner }: Q): f32 { inner.a = 5.0; return inner.a; }',
    code: 'TS8099',
    sentence:
      '"inner" would name a part of the object that the destructured parameter takes, which ' +
      'already has a name, and the function writes an object after that. One object under two ' +
      'names is not supported yet (change 0142, stage 2). Name the parameter, "p", and read ' +
      'and write the part through that name.',
    rewrite: 'function f(p: Q): f32 { p.inner.a = 5.0; return p.inner.a; }',
  },
  {
    name: 'two patterns, the second of which is written',
    refused: 'function f({ a }: P, { inner }: Q): f32 { inner.a = a; return inner.a; }',
    code: 'TS8099',
    sentence:
      '"inner" would name a part of the object that the destructured parameter takes, which ' +
      'already has a name, and the function writes an object after that. One object under two ' +
      'names is not supported yet (change 0142, stage 2). Name the parameter, "p2", and read ' +
      'and write the part through that name.',
    rewrite: 'function f({ a }: P, p2: Q): f32 { p2.inner.a = a; return p2.inner.a; }',
  },
];

describe('the form that a refusal names compiles', () => {
  for (const { name, refused, code, sentence, rewrite } of REWRITES)
    it(`for ${name}`, () => {
      bothRefuse(program(refused), code, sentence);
      bothTake(program(rewrite));
    });

  const host = (decls: string): string => program(decls);
  const HOSTS: readonly (readonly [string, string, string, string])[] = [
    [
      'declare function h({ a }: P): f32;',
      '{ a }',
      'declare one parameter for each field, and pass the fields.',
      'declare function h(a: f32, b: f32): f32;',
    ],
    [
      'declare function h([u, v]: array<f32, 2>): f32;',
      '[u, v]',
      'declare one parameter for each element, and pass the elements.',
      'declare function h(u: f32, v: f32): f32;',
    ],
    [
      'declare function h({ x }: vec2f): f32;',
      '{ x }',
      'declare one plain parameter, "p: vec2f".',
      'declare function h(p: vec2f): f32;',
    ],
    [
      'declare function h({ x }): f32;',
      '{ x }',
      'declare a plain parameter "p", and give it its type.',
      'declare function h(p: vec2f): f32;',
    ],
  ];
  for (const [refused, shown, instead, rewrite] of HOSTS)
    it(`for ${refused}`, () => {
      bothRefuse(
        host(refused),
        'TS8020',
        `Host function "h" has a destructured parameter, "${shown}", which is not supported ` +
          `yet: ${instead}`,
      );
      bothTake(host(rewrite));
    });

  it('for an entry, a written binding included', () => {
    const head = '"use typeshade";\ntype V = { uv: location<0, vec2f> };\n';
    bothRefuse(
      `${head}@fragment export function fs({ uv }: V): vec4f { uv.x = 1.0; return vec4f(uv, 0.0, 1.0); }`,
      'TS8020',
      'An entry\'s parameters come from the pipeline, and a destructured one, "{ uv }", is not ' +
        'supported yet. Name the parameter, "p: V", and destructure it in the body: ' +
        'let { uv } = p;',
    );
    bothTake(
      `${head}@fragment export function fs(p: V): vec4f { let { uv } = p; uv.x = 1.0; return vec4f(uv, 0.0, 1.0); }`,
    );
  });

  it('refuses a parameter property once', () => {
    bothRefuse(
      program('class D { constructor(public { a }: P) {} }'),
      'TS8020',
      'A parameter property cannot be destructured (TypeScript\'s TS1187): "{ a }".',
    );
  });
});

describe('a declaration with no body', () => {
  const overloaded = (signature: string): string =>
    program(`${signature}\nfunction f({ a }: P): f32 { return a; }`);
  const said = (source: string) => bothHalves(source);

  it('refuses an overload signature with an untyped pattern', () => {
    const { compiler, editor } = said(overloaded('function f({ a }): f32;'));
    const sentence = 'typeshade TS8002: Parameter "{ a }" requires a TypeShade type annotation.';
    expect(compiler).toEqual([sentence]);
    expect(editor).toContain(sentence);
    expect(editor.join()).not.toContain('7031');
  });

  it('refuses an overload signature with an optional pattern', () => {
    const { compiler, editor } = said(overloaded('function f({ a }?: P): f32;'));
    const sentence =
      'typeshade TS8020: An overload signature has a destructured parameter that is optional, ' +
      '"{ a }", which is not supported yet: remove the "?", as in "{ a }: P".';
    expect(compiler).toEqual([sentence]);
    expect(editor).toContain(sentence);
    bothTake(overloaded('function f({ a }: P): f32;'));
  });

  it('refuses the overload signature of a method and of a constructor', () => {
    const { compiler } = said(
      program(`class D {
  constructor({ a }?: P);
  constructor({ a }: P) {}
  m({ a }): f32;
  m({ a }: P): f32 { return a; }
}`),
    );
    expect(compiler.map((line) => line.slice(0, 16)).sort()).toEqual([
      'typeshade TS8002',
      'typeshade TS8020',
    ]);
  });

  const UNSAID: readonly (readonly [string, string, string])[] = [
    ['an uncalled generic function', 'function f<T>({ a }, t: T): T { return t; }', '7031'],
    ['an uncalled generic class', 'class D<T> { m({ a }): f32 { return 1.0; } }', '7031'],
    ['a function type alias', 'type G = ({ a }) => f32;', '7031'],
    ['an abstract method', 'abstract class S { abstract m({ a }): f32; }', '7031'],
    ['an interface method', 'interface S { m({ a }): f32; }', '7031'],
    [
      'an uncalled generic function, optional',
      'function f<T>({ a }?: P): f32 { return 1.0; }',
      '2463',
    ],
  ];
  for (const [name, decls, code] of UNSAID)
    it(`keeps the report of TypeScript where the compiler has none: ${name}`, () => {
      const { compiler, editor } = said(program(decls));
      expect(compiler).toEqual([]);
      expect(editor.filter((line) => line.startsWith(`typescript ${code}:`))).toHaveLength(1);
    });
});

describe('the analyses that read parameter names', () => {
  const LOST = 'let time: f32 = 0;\nexport function setTime(v: f32) { time = v; }\n';
  const READS = '@fragment export function fs(): vec4f { return vec4f(time); }\n';
  const lost = (decls: string): readonly string[] => {
    const halves = bothHalves(`"use typeshade";\n${LOST}${decls}\n${READS}`);
    expect(halves.compiler).toEqual([]);
    return halves.editor.map((line) => line.slice(0, 16));
  };
  const GETTER = 'class G { k: f32 = 1.0; get x(): f32 { return time; } }\n';

  it('count a getter that a pattern of an unlowered function reads', () => {
    expect(
      lost(`${GETTER}export function h<U>({ x }: G, u: U): f32 { setTime(1.); return x; }`),
    ).toEqual([]);
  });

  it('count a getter that the pattern of an arrow inside an unlowered function reads', () => {
    expect(
      lost(`${GETTER}export function h<U>(c: G, u: U): f32 {
  setTime(1.);
  const k = ({ x }: G): f32 => x;
  return k(c);
}`),
    ).toEqual([]);
  });

  it('read a function with a vector pattern through its IR', () => {
    const warns = lost(`${GETTER}function k({ x: a }: vec2f): f32 { return a + vec2f(a).x; }
export function h<U>(u: U): f32 { setTime(1.); return k(vec2f(1.0, 2.0)); }`);
    expect(warns).toEqual(['typeshade TS8082']);
  });

  it('refuse a default that reads a name that a pattern binds', () => {
    const { compiler, editor } = bothHalves(
      program('function f(z: f32 = a, { a }: P): f32 { return z; }'),
    );
    const sentence =
      'typeshade TS8020: A default cannot read the parameter "a": the default is filled in ' +
      'where the function is called, and "a" is an expression there, which would then run a ' +
      'second time. Give "z" a default that stands on its own and compute from "a" in the body.';
    expect(compiler).toEqual([sentence]);
    expect(editor).toContain(sentence);
  });

  it('keep a narrowing over a call of a function with a pattern', () => {
    const decls = `type Round = { kind: "c"; r: f32 };
type Flat = { kind: "s"; w: f32 };
type Held = { s: Round | Flat; k: f32 };
function h({ k }: Held): f32 { return k; }
function f(z: Held): f32 {
  if (z.s.kind === "c") {
    let q = h(z);
    return z.s.r + q;
  }
  return 0.0;
}`;
    expect(value(decls, 'f({ s: { kind: "c", r: 3.0 }, k: 2.0 })')).toBe(5);
  });

  it('take a setter whose pattern has no type', () => {
    const decls = `class D {
  w: f32 = 1.0;
  get v(): P { return { a: this.w, b: 0.0 }; }
  set v({ a }) { this.w = a; }
}
function f(): f32 { let c = new D(); c.v = { a: 7.0, b: 0.0 }; return c.w; }`;
    expect(value(decls, 'f()')).toBe(7);
  });

  it('name the pattern of a parameter that has no host value', () => {
    const face = hostFace(
      '"use typeshade";\nexport function f({ a }: { a: f32; t: atomic<u32> }): f32 { return a; }\n',
      { fileName: '/x/a.shade.ts' },
    );
    expect(face.exports?.[0]).toMatchObject({
      kind: 'never',
      reason: expect.stringContaining('parameter "{ a }": field'),
    });
  });
});

describe('the hover of a generic function', () => {
  it('shows the pattern', () => {
    const { hover } = bothTake(
      program('function gen<T>({ a }: P, t: T): T { return t; }', 'gen(p, 1.0)'),
    );
    expect(hover('gen(p')).toContain('function gen({ a }: P, t: f32): f32');
  });
});

const resource = (decls: string, written: string): string => `"use typeshade";
${decls}
class C { k: f32 = 2.0; get y(): f32 { return this.k; } }
declare const out: storage<f32[], "read_write">;
function f({ y }: C, z: f32 = ${written}): f32 { return y + z; }
@compute([1]) export function cs(): void { out[0] = f(new C()); }
`;

describe('what a default after a pattern may read', () => {
  const U = 'type U = { v: f32 };';
  const changes: readonly (readonly [string, string, string])[] = [
    [
      'grouped read_write storage',
      'declare const xs: group<1, storage<f32[], "read_write">>;',
      'xs[0]',
    ],
    ['a grouped struct', `${U}\ndeclare const u: group<1, storage<U, "read_write">>;`, 'u.v'],
    ['storage with no access written', 'declare const xs: storage<f32[]>;', 'xs[0]'],
    ['a host value', 'declare const h: extern<f32>;', 'h'],
    ['a built-in that reads a place', '', 'max(1.0, out[0])'],
    ['a derivative', '', 'dpdx(1.0)'],
    ['a random number', '', 'Math.random()'],
  ];
  for (const [name, decls, written] of changes)
    it(`refuses ${name}`, () => {
      bothRefuse(
        resource(decls, written),
        'TS8020',
        afterPattern('z', written, bodyInstead(written)),
      );
    });

  it('refuses a type alias of a read_write buffer', () => {
    const alias = 'type R = storage<f32[], "read_write">;\ndeclare const xs: R;';
    const { compiler, editor } = bothHalves(resource(alias, 'xs[0]'));
    const sentence = `typeshade TS8020: ${afterPattern('z', 'xs[0]', bodyInstead('xs[0]'))}`;
    expect(compiler).toContain(sentence);
    expect(editor).toContain(sentence);
  });

  it('refuses a getter of a uniform', () => {
    const decls =
      'class V { a: f32 = 0.0; get twice(): f32 { return this.a * 2.0; } }\n' +
      'declare const u: uniform<V>;';
    const { compiler } = bothHalves(resource(decls, 'u.twice'));
    expect(compiler).toContain(
      `typeshade TS8020: ${afterPattern('z', 'u.twice', bodyInstead('u.twice'))}`,
    );
  });

  const kept: readonly (readonly [string, string, string])[] = [
    ['read storage', 'declare const xs: storage<f32[], "read">;', 'xs[0]'],
    ['grouped read storage', 'declare const xs: group<1, storage<f32[], "read">>;', 'xs[0]'],
    ['a uniform', `${U}\ndeclare const u: uniform<U>;`, 'u.v'],
    ['pure built-ins', '', 'sqrt(4.0) + Math.sqrt(9.0) + max(radians(45.0), 1.0)'],
  ];
  for (const [name, decls, written] of kept)
    it(`takes ${name}`, () => {
      bothTake(resource(decls, written));
    });
});

describe('the body form that the sentence about a default names', () => {
  for (const written of ['mm > 0.0 ? mm : 2.0', 'mm + g()'])
    it(`puts "${written}" in parentheses and compiles`, () => {
      bothRefuse(
        changing(`function f({ y }: C, z: f32 = ${written}): f32 { return y + z; }`),
        'TS8020',
        afterPattern('z', written, bodyInstead(`(${written})`)),
      );
      const rewrite = `function f({ y }: C, z?: f32): f32 {
  let zValue = z ?? (${written});
  return y + zValue;
}`;
      expect(value(rewrite, 'f(new C(), 1.0)', changing)).toBe(3);
    });

  for (const written of ['mm++', '--mm', '(mm = 3.0)', 'max(mm += 1.0, 2.0)'])
    it(`is not named for "${written}", which writes inside an expression`, () => {
      const { compiler, editor } = bothHalves(
        changing(`function f({ y }: C, z: f32 = ${written}): f32 { return y + z; }`),
      );
      const text = afterPattern('z', written, 'Remove the default, and pass "z" at each call.');
      expect(compiler).toContain(`typeshade TS8020: ${text}`);
      expect(editor).toContain(`typeshade TS8020: ${text}`);
    });

  for (const taken of [
    'function f({ y }: C, z: f32 = g()): f32 { let zValue = 1.0; return y + z + zValue; }',
    'function f({ y }: C, z: f32 = g(), zValue: f32 = 1.0): f32 { return y + z + zValue; }',
  ])
    it(`does not take a name that is declared: ${taken}`, () => {
      const { compiler } = bothHalves(changing(taken));
      expect(compiler).toContain(
        `typeshade TS8020: ${afterPattern(
          'z',
          'g()',
          'Write "z?: f32", and start the body with "let zValue2 = z ?? g();".',
        )}`,
      );
    });
});

describe('no message names the emitted parameter', () => {
  it('of a method that a runtime dispatch cannot run', () => {
    const { compiler, editor } = bothHalves(`"use typeshade";
class A { h: f32 = 0.0; m(c: vec2f): f32 { return c.x; } }
class B extends A { override m({ x }: vec3f): f32 { return x; } }
@fragment export function fs(x: location<0, f32>): vec4f {
  const o: A = x > 0.0 ? new B() : new A();
  return vec4f(o.m(vec2f(1.0)));
}
`);
    for (const half of [compiler, editor]) {
      expect(half.join()).toContain('"A.m" runs "B.m" for a "B", which takes vec3 as "{ x }"');
      expect(half.join()).not.toMatch(/\barg\d/);
    }
  });

  for (const [kind, member] of [
    ['a method', 'm({ t }: T): f32 { return this.w; }'],
    ['a constructor', 'constructor({ t }: T) { this.w = 2.0; }'],
    ['a setter', 'set v({ t }: T) { this.w = 2.0; }'],
  ] as const)
    it(`of ${kind} in the host declaration`, () => {
      const face = hostFace(
        `"use typeshade";
type T = { t: texture_2d<f32> };
export class K { w: f32 = 1.0; ${member} }
`,
        { fileName: '/k.ts' },
      );
      expect(face.view).toContain('Not callable from host code: parameter "{ t }": field T.t');
      expect(face.view).not.toMatch(/\barg\d/);
    });

  const shared = `type H = { inner: P; list: array<f32, 2> };
let gq: H;
let ps: array<P, 2>;
function w(): void { gq.inner.a = 9.0; ps[0].a = 2.0; }
function rd(p: P): f32 { w(); return p.a; }
`;
  const refusal = (object: string, callee: string, param: string): string =>
    `This call hands "${object}" to "${callee}", which reads its parameter "${param}" after ` +
    `"w" writes "${object}" by its name: one object under two names inside "${callee}", which ` +
    `is not supported yet (change 0142, stage 2). Read "${object}" by its name inside ` +
    `"${callee}" after the write, or read the parameter before it.`;

  for (const [name, decls, call, object, callee, param] of [
    [
      'a function',
      'function f({ inner }: H): f32 { return rd(inner); }',
      'f(gq)',
      'gq',
      'f',
      '{ inner }',
    ],
    [
      'an array pattern',
      'function f([u, v]: array<P, 2>): f32 { return rd(u); }',
      'f(ps)',
      'ps',
      'f',
      '[u, v]',
    ],
    [
      'a local function',
      'function k(): f32 { function f({ inner }: H): f32 { return rd(inner); } return f(gq); }',
      'k()',
      'gq',
      'k_f',
      '{ inner }',
    ],
  ] as const)
    it(`of ${name}`, () => {
      const source = program(`${shared}${decls}`, call);
      const { compiler, editor } = bothHalves(source);
      const sentence = `typeshade TS8074: ${refusal(object, callee, param)}`;
      expect(compiler).toContain(sentence);
      expect(editor).toContain(sentence);
      expect([...compiler, ...editor].join()).not.toMatch(/\barg\d/);
    });
});
