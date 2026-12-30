import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../core/oracle.js';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { typescriptValue } from '../../../testing/typescript-value.js';
import { compile } from '../compile.js';

const DECLARED = `"use typeshade";
class Base { kind: 'a' | 'b' | 'c' = 'a'; }
class Settable { kind: 'a' | 'b' | 'c' = 'a'; set(k: 'a' | 'b' | 'c'): void { this.kind = k; } }
class Sub extends Base { kind: 'b' = 'b'; e: f32 = 7.; }
class Changed extends Settable { kind: 'b' = 'b'; e: f32 = 7.; }
class Two extends Base { kind: 'b' | 'c' = 'c'; e: f32 = 4.; }
abstract class Shape { abstract readonly kind: 'a' | 'b'; }
class First extends Shape { readonly kind: 'a' = 'a'; p: f32 = 5.; }
class Second extends Shape { readonly kind: 'b' = 'b'; q: f32 = 6.; }
interface Tagged { kind: 'a' | 'b'; g: f32 }
interface WithP extends Tagged { kind: 'a'; p: f32 }
interface WithQ extends Tagged { kind: 'b'; q: f32 }
class Other3 { kind: 'z' = 'z'; }
class Other { kind: 'a' = 'a'; w: f32 = 3.; }
function shape(x: f32): First | Second { if (x > 1.) { return new First(); } return new Second(); }
function tagged(x: f32): WithP | WithQ { if (x > 1.) { return { kind: 'a', g: 1., p: 5. }; } return { kind: 'b', g: 2., q: 6. }; }
function sub(x: f32): Sub | Other { if (x > 1.) { return new Other(); } return new Sub(); }
function two(x: f32): Two | Other { if (x > 1.) { return new Other(); } return new Two(); }
function any(x: f32): Base | Sub | Other3 { if (x > 1.) { return new Base(); } if (x > 0.7) { return new Other3(); } return new Sub(); }
function changed(x: f32): Changed | Other { if (x > 1.) { return new Other(); } const s = new Changed(); if (x > 0.7) { s.set('a'); } return s; }
`;

function runsAsTypeScript(body: string): void {
  const source = `${DECLARED}export function f(x: f32): f32 { ${body} }\n`;
  bothTake(source);
  const f = compileModule(compile(source).module!).fns['f']!;
  for (const x of [0.5, 0.8, 2]) expect(f(x)).toBe(typescriptValue(source, 'f', [x]) as number);
}

describe('a key field that members of a union narrow tells them apart', () => {
  it.each([
    ['two subclasses of one base', `const u = shape(x); return u.kind === 'a' ? u.p : u.q;`],
    ['two interfaces', `const u = tagged(x); return u.kind === 'a' ? u.p : u.q;`],
    ['a subclass beside a class', `const u = sub(x); return u.kind === 'b' ? u.e : u.w;`],
    ['a member of two keys', `const u = two(x); return u.kind === 'a' ? u.w : u.e;`],
    [
      'a base beside its subclass',
      `const u = any(x); return u.kind === 'a' ? 1. : u.kind === 'b' ? 2. : 3.;`,
    ],
    [
      'a key that a method of the base changed',
      `const u = changed(x); return u.kind === 'a' ? 1. : 2.;`,
    ],
    [
      'a switch on a changed key',
      `const u = changed(x); switch (u.kind) { case 'a': return 1.; default: return 2.; }`,
    ],
    [
      'a switch',
      `const u = shape(x); switch (u.kind) { case 'a': return u.p; default: return u.q; }`,
    ],
  ])('%s', (_, body) => {
    runsAsTypeScript(body);
  });
});

const STORED = `"use typeshade";
type AB = 'a' | 'b';
function k(x: f32): AB { return x > 1. ? 'b' : 'a'; }
class Ba { kind: AB = 'a'; v: f32 = 3.; reset(): void { this.kind = 'a'; } }
class Bp { v: f32 = 3.; constructor(public kind: AB) {} }
class OA { kind: 'a' = 'a'; v: f32 = 7.; }
interface T { kind: AB; v: f32 }
interface W extends T { kind: 'b'; z: f32 }
interface Q { kind: 'a'; v: f32 }
`;

const beside = (declared: string, body: string): string => `${STORED}${declared}
function g(x: f32): S | OA { if (x > 1.) { return new OA(); } return new S(); }
export function f(x: f32): f32 { const u = g(x); ${body} }
`;

const unread = (union: string, test: string): string =>
  `"u" is "${union}" here, and ".v" needs one of its members. Test it first, ${test}.`;

describe('a narrowed key field that can hold another key is read by the stored key', () => {
  it.each([
    ['a declare field', `class S extends Ba { declare kind: 'b'; }`],
    [
      'a key the constructor passes on',
      `class S extends Bp { declare kind: 'b'; constructor() { super('a'); } }`,
    ],
    ['a method of the base that writes the field', `class S extends Ba { kind: 'b' = 'b'; }`],
  ])('%s', (_, declared) => {
    for (const body of [
      `return u.kind === 'a' ? u.v : 100.;`,
      `return u.kind === 'b' ? 100. : u.v;`,
      `if (u.kind === 'b') { return 100.; } return u.v;`,
      `switch (u.kind) { case 'a': return u.v; default: return 100.; }`,
    ])
      bothRefuse(
        beside(declared, body),
        'TS8003',
        unread('S | OA', '"if (u instanceof S)" or "if (u instanceof OA)"'),
      );
  });

  it.each([
    ['a method', `constructor(i: T) { this.item = i; } poke(): void { this.item.kind = 'a'; }`],
    [
      'the constructor',
      `constructor(i: T) { this.item = i; this.item.kind = 'a'; } poke(): void {}`,
    ],
  ])('a write through a type parameter, in %s', (_, members) => {
    const source = `${DECLARED}
class Few extends Base { kind: 'b' = 'b'; v: f32 = 3.; }
class OA { kind: 'a' = 'a'; v: f32 = 7.; }
class Box<T extends Base> { item: T; ${members} }
function g(x: f32): Few | OA { if (x > 1.) { return new OA(); } const b = new Box<Few>(new Few()); if (x > .6) { b.poke(); } return b.item; }
export function f(x: f32): f32 { const u = g(x); if (u.kind === 'a') { return u.v; } return 100.; }
`;
    bothRefuse(
      source,
      'TS8003',
      unread('Few | OA', '"if (u instanceof Few)" or "if (u instanceof OA)"'),
    );
  });

  const FEW = `class Few extends Base { kind: 'b' = 'b'; v: f32 = 3.; }
class OA { kind: 'a' = 'a'; v: f32 = 7.; }
class Held { item: Few = new Few(); }
function key(x: f32): 'a' | 'b' { return x > .6 ? 'a' : 'b'; }`;
  it.each([
    ['a name', `s.kind = 'a';`],
    ['a value that may be another key', `s.kind = key(x);`],
    ['a field that holds the object', `const h = new Held(); h.item.kind = 'a'; return h.item;`],
  ])('a write that gives another key through %s', (_, write) => {
    const source = `${DECLARED}${FEW}
function g(x: f32): Few | OA { if (x > 1.) { return new OA(); } const s = new Few(); if (x > .6) { ${write} } return s; }
export function f(x: f32): f32 { const u = g(x); if (u.kind === 'a') { return u.v; } return 100.; }
`;
    expect(bothHalves(source).compiler).toEqual([
      `typeshade TS8003: ${unread('Few | OA', '"if (u instanceof Few)" or "if (u instanceof OA)"')}`,
    ]);
  });

  it('a write of one of the fewer keys, or in a class of its own, keeps the narrowing', () => {
    const source = `${DECLARED}${FEW}
function g(x: f32): Few | OA { if (x > 1.) { return new OA(); } const s = new Few(); s.kind = 'b'; const t = new Settable(); t.set('c'); return s; }
export function f(x: f32): f32 { const u = g(x); if (u.kind === 'a') { return u.v; } return 100.; }
`;
    bothTake(source);
    const f = compileModule(compile(source).module!).fns['f']!;
    for (const x of [0.5, 0.8, 2]) expect(f(x)).toBe(typescriptValue(source, 'f', [x]) as number);
  });

  const literal = (made: string): string => `${STORED}
function g(x: f32): W | Q { if (x > 2.) { return { kind: 'a', v: 7. }; } ${made} }
export function f(x: f32): f32 { const u = g(x); return u.kind === 'a' ? u.v : 100.; }
`;

  it('an object literal that the union it is returned as takes with another key', () => {
    bothRefuse(
      literal(`return { kind: k(x), v: 3., z: 1. };`),
      'TS8003',
      unread('W | Q', '"if (u.kind === "a")"'),
    );
  });
});

const LIBRARY = `"use typeshade";
export class Ba { kind: 'a' | 'b' = 'a'; v: f32 = 3.; }
`;

const OA = `class OA { kind: 'a' = 'a'; v: f32 = 7.; }
class SB extends Ba { kind: 'b' = 'b'; }`;

const BASE = `class Ba { kind: 'a' | 'b' = 'a'; v: f32 = 3.; }`;

const written = (base: string, statement: string, extra = ''): string => `"use typeshade";
${base}
${OA}
${extra}
function g(x: f32): SB | OA { if (x > 1.) { return new OA(); } const s = new SB(); if (x > 0.6) { ${statement} } return s; }
export function f(x: f32): f32 { const u = g(x); return u.kind === 'a' ? u.v : 100.; }
`;

const based = (members: string): string =>
  `class Ba { kind: 'a' | 'b' = 'a'; v: f32 = 3.; ${members} }`;

const ofUnion = (union: string): string =>
  unread(
    union,
    union
      .split(' | ')
      .map((m) => `"if (u instanceof ${m})"`)
      .join(' or '),
  );

describe('the writes that reach a narrowed key field', () => {
  it.each([
    ['an alias of this', based(`go(): void { const t = this; t.kind = 'a'; }`), 's.go();'],
    [
      'an arrow function',
      based(`go(): void { const c = () => { this.kind = 'a'; }; c(); }`),
      's.go();',
    ],
    ['a setter', based(`set z(n: f32) { this.kind = 'a'; }`), 's.z = 1.;'],
  ])('refuses the read after %s of the base', (_, base, statement) => {
    bothRefuse(written(base, statement), 'TS8003', ofUnion('SB | OA'));
  });

  it.each([
    [
      'a function writes a parameter of the base',
      'const q = new Ba(); rs(q);',
      `function rs(b: Ba): void { b.kind = 'b'; }`,
    ],
    [
      'an unrelated class writes its field',
      `const q = new Q(); q.kind = 'b';`,
      `class Q { kind: 'a' | 'b' = 'a'; flip(): void { this.kind = 'b'; } }`,
    ],
    ['an instance of the base is written', `const q = new Ba(); q.kind = 'b';`, ''],
  ])('takes the read where %s', (_, statement, extra) => {
    const source = written(BASE, statement, extra);
    bothTake(source);
    const f = compileModule(compile(source).module!).fns['f']!;
    for (const x of [0.5, 0.8, 2]) expect(f(x)).toBe(typescriptValue(source, 'f', [x]) as number);
  });

  it('takes the read with a base that another file declares', () => {
    const source = `"use typeshade";\nimport { Ba } from './lib.shade';\n${written('', '').slice('"use typeshade";\n'.length)}`;
    const halves = bothHalves(source, {
      fileName: '/a.shade.ts',
      compile: { readDocument: (path) => (path === '/lib.shade.ts' ? LIBRARY : undefined) },
    });
    expect(halves.compiler).toEqual([]);
    const f = compileModule(halves.result.module!).fns['f']!;
    for (const x of [0.5, 0.8, 2]) expect(f(x)).toBe(x > 1 ? 7 : 100);
  });

  it('refuses the read where a mixin over the narrow class writes the field', () => {
    const mixin = `type Ctor<T> = new (...args: any[]) => T;
function M<T extends Ctor<Ba>>(Held: T) { return class extends Held { poke(): void { this.kind = 'a'; } }; }
class D extends M(SB) {}`;
    bothRefuse(
      `"use typeshade";
${BASE}
${OA}
${mixin}
function g(x: f32): D | OA { if (x > 1.) { return new OA(); } const s = new D(); s.poke(); return s; }
export function f(x: f32): f32 { const u = g(x); return u.kind === 'a' ? u.v : 100.; }
`,
      'TS8003',
      ofUnion('D | OA'),
    );
  });

  it('refuses the read where an object literal gives a class another key', () => {
    bothRefuse(
      `"use typeshade";
${BASE}
class OA { kind: 'a' = 'a'; v: f32 = 7.; }
class SB extends Ba { kind: 'b' = 'b'; z: f32 = 1.; }
function k(x: f32): 'a' | 'b' { return x > 1. ? 'b' : 'a'; }
function g(x: f32): SB | OA { if (x > 2.) { return new OA(); } return { kind: k(x), v: 3., z: 1. }; }
export function f(x: f32): f32 { const u = g(x); return u.kind === 'a' ? u.v : 100.; }
`,
      'TS8003',
      ofUnion('SB | OA'),
    );
  });

  const spreadInto = (literal: string): string => `"use typeshade";
interface T { kind: 'a' | 'b'; v: f32 }
interface W extends T { kind: 'b'; z: f32 }
interface Q { kind: 'a'; v: f32 }
function g(x: f32): W | Q {
  if (x > 1.) { return { kind: 'a', v: 7. }; }
  const t: T = { kind: 'a', v: 3. };
  const w: W = ${literal};
  return w;
}
export function f(x: f32): f32 { const u = g(x); if (u.kind === 'a') { return u.v; } return 100.; }
`;

  it.each(['{ ...t, z: 1. } as W', '{ z: 1., ...t } as W'])(
    'refuses the read where %s spreads another key into the narrow type',
    (literal) => {
      const said =
        '"u" is "W | Q" here, and ".v" needs one of its members. Test it first, "if (u.kind === "a")".';
      bothRefuse(spreadInto(literal), 'TS8003', said);
    },
  );

  it('takes the read where the key is written after the spread', () => {
    const source = spreadInto("{ ...t, kind: 'b', z: 1. }");
    bothTake(source);
    const f = compileModule(compile(source).module!).fns['f']!;
    for (const x of [0.5, 2]) expect(f(x)).toBe(typescriptValue(source, 'f', [x]) as number);
  });
});
