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

const classes = (
  inC: string,
  inD: string,
  use: string,
): string => `class C { v: f32 = 1.; q(): f32 { return this.v; } ${inC} }
class D extends C { d: f32 = 6.; q(): f32 { return this.d; } ${inD} }
${use}`;
const BOTH = 'g(new D()) + g(new C()) * 100.';

describe('a call that picks its method by the tag, with overrides that differ (Rule 8.9)', () => {
  it.each([
    [
      'an override that gives back a class below',
      'mk(): C { return new C(); }',
      'mk(): D { return new D(); }',
      'function g(c: C): f32 { return c.mk().q(); }',
      106,
    ],
    [
      'an override that writes its object and gives back a class below',
      's(): R { this.v = 2.; return new R(); }',
      's(): R2 { this.d = 8.; return new R2(); }',
      'class R { r: f32 = 3.; q(): f32 { return 1.; } }\nclass R2 extends R { q(): f32 { return this.r; } }\nfunction g(c: C): f32 { let o: C = new D(); const r = o.s(); return r.q() + o.q() * 10. + c.q() * 0.; }',
      8383,
    ],
    [
      'a default that both give',
      'k(x: f32 = 2.): f32 { return x + this.v; }',
      'k(x: f32 = 2.): f32 { return x + this.d; }',
      'function g(c: C): f32 { return c.k(); }',
      308,
    ],
    [
      'an optional parameter',
      'k(x?: f32): f32 { return x === undefined ? 2. : x; }',
      'k(x?: f32): f32 { return x === undefined ? 5. : x * 2.; }',
      'function g(c: C): f32 { return c.k() + c.k(1.) * 10.; }',
      1225,
    ],
    [
      'an override with fewer parameters',
      'k(x: f32): f32 { return x; }',
      'k(): f32 { return 9.; }',
      'function g(c: C): f32 { return c.k(3.); }',
      309,
    ],
    [
      'an override with one more parameter that has a default',
      'k(): f32 { return 4.; }',
      'k(x: f32 = 5.): f32 { return x; }',
      'function g(c: C): f32 { return c.k(); }',
      405,
    ],
    [
      'an override that takes the base of the parameter',
      'k(x: R): f32 { return x.r; }',
      'k(x: S): f32 { return x.s; }',
      'class S { s: f32 = 2.; }\nclass R extends S { r: f32 = 3.; }\nfunction g(c: C): f32 { return c.k(new R()); }',
      302,
    ],
    [
      'a spread of an object that has a tag',
      '',
      '',
      'interface S { v: f32 }\nfunction h(s: S): f32 { return s.v; }\nfunction g(c: C): f32 { const s: S = { ...c }; return h(s) + c.q(); }',
      207,
    ],
  ])('%s', (_, inC, inD, use, want) => {
    const source = program(classes(inC, inD, use), BOTH);
    expect(typeScriptValue(source)).toBe(want);
    expect(valuesAt(source)).toEqual([want, want, want]);
  });

  it('an argument keeps its class when only a field of the result is read', () => {
    const source = program(
      `class S { s: f32 = 2.; q(): f32 { return 7.; } }
class R extends S { r: f32 = 3.; }
class R2 extends R { q(): f32 { return 8.; } }
class O { s: f32 = 0.; constructor(s: f32) { this.s = s; } }
class C { v: f32 = 1.; k(x: R): O { return new O(x.q()); } }
class D extends C { k(x: S): O { return new O(x.q() * 10.); } }
function h(c: C): f32 { return c.k(new R2()).s; }`,
      'h(new D()) + h(new C())',
    );
    expect(typeScriptValue(source)).toBe(88);
    expect(valuesAt(source)).toEqual([88, 88, 88]);
  });

  it('a default of the same text that names another constant is another default', () => {
    bothRefuse(
      program(
        `const K: f32 = 2.;
class C { v: f32 = 1.; k(x: f32 = K): f32 { return x; } }
namespace M { const K: f32 = 3.; export class D extends C { d: f32 = 6.; k(x: f32 = K): f32 { return x; } } }
function g(c: C): f32 { return c.k(); }`,
        'g(new M.D()) + g(new C()) * 100.',
      ),
      'TS8099',
      '"C.k" runs "M.D.k" for a "M.D", which gives an argument another default, unlike the one it is called as. This is not supported yet: write both alike, or call it on a value typed "M.D" (Rule 8.9).',
    );
  });

  it('an abstract class with one class below it', () => {
    const source = program(
      `abstract class S { v: f32 = 1.; abstract area(): f32; twice(): f32 { return this.area() * 2.; } }
class Sq extends S { area(): f32 { return this.v + 2.; } }
function f(s: S): f32 { return s.twice() + s.area() * 10.; }`,
      'f(new Sq())',
    );
    expect(typeScriptValue(source)).toBe(36);
    expect(valuesAt(source)).toEqual([36, 36, 36]);
  });

  const unlike = (what: string): string =>
    `"C.k" runs "D.k" for a "D", which ${what}, unlike the one it is called as. This is not supported yet: write both alike, or call it on a value typed "D" (Rule 8.9).`;

  it.each([
    [
      'writes its object where the base does not',
      'k(x: f32): f32 { return x; }',
      'k(x: f32): f32 { this.d = x; return x; }',
      'c.k(2.)',
      'changes its object',
      2,
    ],
    [
      'gives an omitted argument another default',
      'k(x: f32 = 2.): f32 { return x + this.v; }',
      'k(x: f32 = 3.): f32 { return x + this.d; }',
      'c.k()',
      'gives an argument another default',
      9,
    ],
  ])('an override that %s is refused only where one can run', (_, inC, inD, call, what, alone) => {
    const use = `function g(c: C): f32 { return ${call}; }\nfunction f(c: C): f32 { return c.q(); }`;
    bothRefuse(program(classes(inC, inD, use), 'g(new D())'), 'TS8099', unlike(what));
    const typed = program(
      classes(inC, inD, `function g(c: D): f32 { return ${call}; }`),
      'g(new D()) + new C().q() * 0.',
    );
    expect(typeScriptValue(typed)).toBe(alone);
    expect(valuesAt(typed)).toEqual(Array(3).fill(alone));
  });

  it('a hierarchy of 18 classes, each typed once, settles', () => {
    const depth = 18;
    const chain = Array.from({ length: depth }, (_, i) =>
      i === 0
        ? 'class A0 { v: f32 = 0.; q(): f32 { return 0.; } }'
        : `class A${i} extends A${i - 1} { q(): f32 { return ${i}.; } }`,
    );
    const calls = Array.from({ length: depth }, (_, i) => {
      const next = depth - 1 - i;
      return next === depth - 1
        ? `function h${next}(a: A${next}): f32 { return a.q(); }`
        : `function h${next}(a: A${next}): f32 { return h${next + 1}(a as A${next + 1}); }`;
    });
    const source = program([...chain, ...calls].join('\n'), 'h0(new A17())');
    expect(typeScriptValue(source)).toBe(17);
    expect(valuesAt(source)).toEqual([17, 17, 17]);
  });
});

describe('a method of a base that is handed to a call (Rule 8.18)', () => {
  const APPLY = 'function ap(g: (a: f32) => f32): f32 { return g(2.); }';
  const pair = (inB: string, inC: string): string =>
    `${APPLY}\nclass B { v: f32 = 4.; ${inB} }\nclass C extends B { ${inC} }\n` +
    'function q(b: B): f32 { return ap(b.m); }';

  it('runs the method of the class of the object', () => {
    const source = program(
      pair('m(x: f32): f32 { return x + 1.; }', 'm(x: f32): f32 { return x + 5.; }'),
      'q(new C()) * 100. + q(new B())',
    );
    expect(typeScriptValue(source)).toBe(703);
    expect(valuesAt(source)).toEqual([703, 703, 703]);
  });

  it('is refused when an override gives an omitted argument another default', () => {
    const source = pair(
      'm(x: f32, y: f32 = 1.): f32 { return x + y; }',
      'm(x: f32, y: f32 = 5.): f32 { return x + y; }',
    );
    bothRefuse(
      program(source, 'q(new C())'),
      'TS8099',
      '"B.m" runs "C.m" for a "C", which gives an argument another default, unlike the one it is called as. This is not supported yet: write both alike, or call it on a value typed "C" (Rule 8.9).',
    );
  });

  it('is refused when an override is compiled once for each type', () => {
    const generic = (add: string): string =>
      `m<T extends f32 | u32>(x: T): f32 { return f32(x)${add}; }`;
    bothRefuse(
      program(pair(generic(''), generic(' + 10.')), 'q(new C())'),
      'TS8099',
      '"B.m" is compiled once for each set of types or functions its calls give it, in "B" or in a class below it, and an object typed "B" can be one of several classes, known only at run time. This is not supported yet: call it on an object typed as a class that nothing extends (Rule 8.9).',
    );
  });

  it.each([
    [
      'one that writes a parameter',
      'm(x: f32): f32 { this.v += x; return this.v; }',
      '"C.m" changes its object, and "c" is a parameter, which a function cannot write; copy it into a let first.',
    ],
    [
      'read for the width of its argument',
      'm(x): f32 { return f32(x); }',
      '"C.m" reads the width of a number parameter from the arguments of a call, and a function value has no call: write the type of each parameter, or hand over an arrow function that calls it.',
    ],
  ])('says the refusal of a method that is %s', (_, method, sentence) => {
    const source = `${APPLY}\nclass C { v: f32 = 4.; ${method} }\nfunction q(c: C): f32 { return ap(c.m); }`;
    bothRefuse(program(source, 'q(new C())'), 'TS8035', sentence);
  });
});
