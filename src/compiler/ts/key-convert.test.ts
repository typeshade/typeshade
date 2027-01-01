// Verifies: Rule 4.1 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { takesAsTypeScript } from '../../testing/typescript-value.js';
import { compile } from './compile.js';

interface Sets {
  readonly narrow: string;
  readonly wide: string;
  readonly value: string;
  readonly key: string;
}

const SETS: Readonly<Record<string, Sets>> = {
  'one key of two': { narrow: `'b'`, wide: `'a' | 'b'`, value: `'b'`, key: `'b'` },
  'two keys of three': {
    narrow: `'b' | 'c'`,
    wide: `'a' | 'b' | 'c'`,
    value: `(x > 0. ? 'c' : 'b')`,
    key: `'c'`,
  },
  'the first two of three': {
    narrow: `'a' | 'b'`,
    wide: `'a' | 'b' | 'c'`,
    value: `(x > 0. ? 'b' : 'a')`,
    key: `'b'`,
  },
};

interface Shape {
  readonly type: (keys: string) => string;
  readonly of: (value: string) => string;
  readonly read: (value: string) => string;
}

const SHAPES: Readonly<Record<string, Shape>> = {
  'a key': { type: (k) => k, of: (v) => v, read: (r) => r },
  'a list of keys': {
    type: (k) => `array<${k}, 2>`,
    of: (v) => `[${v}, ${v}]`,
    read: (r) => `${r}[1]`,
  },
  'a Record of keys': {
    type: (k) => `Record<'p' | 'q', ${k}>`,
    of: (v) => `{ p: ${v}, q: ${v} }`,
    read: (r) => `${r}.q`,
  },
};

interface Parts {
  readonly narrow: string;
  readonly wide: string;
  readonly value: string;
  readonly other: string;
  readonly is: (read: string) => string;
}

const TWO = (read: string): string => `function h(o: A, x: f32): f32 { return ${read}; }
export function f(x: f32): f32 { return h(new B(), x) * 10. + h(new C(), x); }`;

const OVERRIDES: Readonly<Record<string, (p: Parts) => string>> = {
  'a method': (p) => `class A { z: f32 = 1.; g(x: f32): ${p.wide} { return ${p.other}; } }
class B extends A { g(x: f32): ${p.narrow} { return ${p.value}; } }
class C extends A { y: f32 = 1.; }
${TWO(p.is('o.g(x)'))}`,
  'a getter': (p) => `class A { x: f32 = 1.; get k(): ${p.wide} { return ${p.other}; } }
class B extends A { get k(): ${p.narrow} { const x = this.x; return ${p.value}; } }
class C extends A { y: f32 = 1.; }
${TWO(p.is('o.k'))}`,
  'an abstract method': (p) => `abstract class A { z: f32 = 1.; abstract g(x: f32): ${p.wide}; }
class B extends A { g(x: f32): ${p.narrow} { return ${p.value}; } }
class C extends A { g(x: f32): ${p.wide} { return ${p.other}; } }
${TWO(p.is('o.g(x)'))}`,
  'an abstract getter': (p) => `abstract class A { x: f32 = 1.; abstract get k(): ${p.wide}; }
class B extends A { get k(): ${p.narrow} { const x = this.x; return ${p.value}; } }
class C extends A { get k(): ${p.wide} { return ${p.other}; } }
${TWO(p.is('o.k'))}`,
  'a method of an interface': (p) => `interface A { g(x: f32): ${p.wide}; }
class B implements A { z: f32 = 1.; g(x: f32): ${p.narrow} { return ${p.value}; } }
class C implements A { z: f32 = 1.; g(x: f32): ${p.wide} { return ${p.other}; } }
${TWO(p.is('o.g(x)'))}`,
  'a method that super calls': (
    p,
  ) => `class A { z: f32 = 1.; g(x: f32): ${p.wide} { return ${p.other}; } }
class M extends A { g(x: f32): ${p.narrow} { return ${p.value}; } }
class B extends M { g(x: f32): ${p.narrow} { return super.g(x); } }
class C extends A { y: f32 = 1.; }
${TWO(p.is('o.g(x)'))}`,
};

const spreadOf = (p: Parts, rest: string): string => `interface N { k: ${p.narrow} }
interface W { k: ${p.wide} }
${rest}`;
const IS = (p: Parts): string => p.is('w.k');

const SPREADS: Readonly<Record<string, (p: Parts) => string>> = {
  'a const': (p) =>
    spreadOf(
      p,
      `export function f(x: f32): f32 { const n: N = { k: ${p.value} }; const w: W = { ...n }; return ${IS(p)}; }`,
    ),
  'an argument': (p) =>
    spreadOf(
      p,
      `function g(w: W): f32 { return ${IS(p)}; }
export function f(x: f32): f32 { const n: N = { k: ${p.value} }; return g({ ...n }); }`,
    ),
  'a result': (p) =>
    spreadOf(
      p,
      `function g(n: N): W { return { ...n }; }
export function f(x: f32): f32 { const w = g({ k: ${p.value} }); return ${IS(p)}; }`,
    ),
  'an element of a list': (p) =>
    spreadOf(
      p,
      `export function f(x: f32): f32 {
  const n: N = { k: ${p.value} };
  const l: array<W, 2> = [{ k: ${p.other} }, { ...n }];
  const w = l[1];
  return ${IS(p)};
}`,
    ),
  'a place after another spread': (p) =>
    spreadOf(
      p,
      `export function f(x: f32): f32 {
  const n: N = { k: ${p.value} };
  const o: W = { k: ${p.other} };
  const w: W = { ...o, ...n };
  return ${IS(p)};
}`,
    ),
};

const partsOf = (sets: Sets, shape: Shape): Parts => ({
  narrow: shape.type(sets.narrow),
  wide: shape.type(sets.wide),
  value: shape.of(sets.value),
  other: shape.of(`'a'`),
  is: (read) => `(${shape.read(read)} === ${sets.key} ? 1. : 2.)`,
});

const gives = (program: (p: Parts) => string, want: number): void => {
  for (const sets of Object.values(SETS))
    for (const shape of Object.values(SHAPES))
      takesAsTypeScript(`"use typeshade";\n${program(partsOf(sets, shape))}\n`, 'f', [1], want);
};

describe('a key keeps its name in a wider set of keys', () => {
  for (const [name, program] of Object.entries(OVERRIDES))
    it(`from the override of ${name}`, () => gives(program, 12));

  for (const [name, program] of Object.entries(SPREADS))
    it(`in a spread into ${name}`, () => gives(program, 1));

  it('in the parameter of an override that takes more keys', () => {
    for (const head of [
      'class A { z: f32 = 1.; g(k: NARROW): f32 { return 3.; } }',
      'abstract class A { z: f32 = 1.; abstract g(k: NARROW): f32; }',
    ])
      gives(
        (p) => `${head.replace('NARROW', p.narrow)}
class B extends A { g(k: ${p.wide}): f32 { return ${p.is('k')}; } }
class C extends A { g(k: ${p.narrow}): f32 { return ${p.is('k')} + 1.; } }
function h(o: A, k: ${p.narrow}): f32 { return o.g(k); }
export function f(x: f32): f32 { return h(new B(), ${p.value}) * 10. + h(new C(), ${p.value}); }`,
        12,
      );
  });

  it('in the parameter of an override that has a default of its own', () => {
    for (const sets of Object.values(SETS))
      takesAsTypeScript(
        `"use typeshade";
class A { z: f32 = 1.; g(k: ${sets.narrow} = 'b'): f32 { return 3.; } }
class B extends A { g(k: ${sets.wide} = 'a'): f32 { return k === ${sets.key} ? 1. : 2.; } }
function h(o: A, k: ${sets.narrow} | undefined): f32 { return o.g(k); }
export function f(x: f32): f32 { const k: ${sets.narrow} = ${sets.value}; return h(new B(), k) * 10. + h(new B(), undefined); }
`,
        'f',
        [1],
        12,
      );
  });
});

describe('a key in another set of keys', () => {
  it('runs the override once', () => {
    takesAsTypeScript(
      `"use typeshade";
let m: f32 = 0.;
class A { z: f32 = 1.; g(x: f32): array<'a' | 'b', 2> { m += 1.; return ['a', 'a']; } }
class B extends A { g(x: f32): array<'b', 2> { m += 2.; return ['b', 'b']; } }
function h(o: A, x: f32): f32 { const r = o.g(x); return m * 10. + (r[1] === 'b' ? 1. : 2.); }
export function f(x: f32): f32 { m = 0.; return h(new B(), x); }
`,
      'f',
      [1],
      21,
    );
  });

  it('is left as it is where both sets give the keys one id', () => {
    const { result } = bothTake(`"use typeshade";
interface N { k: 'a' | 'b' }
interface W { k: 'a' | 'b' | 'c' }
@fragment export function fs(uv: location<0, vec2>): vec4 {
  const n: N = { k: uv.x > 0. ? 'b' : 'a' };
  const w: W = { ...n };
  return vec4(w.k === 'b' ? 1. : 2.);
}
`);
    expect(result.wgsl).not.toContain('switch');
  });

  it('is refused for a parameter that takes fewer keys', () => {
    const { diagnostics } = compile(`"use typeshade";
class A { z: f32 = 1.; g(k: 'a' | 'b'): f32 { return k === 'b' ? 1. : 2.; } }
class B extends A { g(k: 'b'): f32 { return k === 'b' ? 1. : 2.; } }
function h(o: A, k: 'a' | 'b'): f32 { return o.g(k); }
export function f(x: f32): f32 { return h(new B(), 'b') + h(new A(), 'b'); }
`);
    expect(diagnostics.map((d) => d.code)).toEqual(['TS8099']);
    expect(diagnostics[0]!.message).toContain('which takes "b" as "k"');
  });
});
