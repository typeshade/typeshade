import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../../core/oracle.js';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { typescriptValue } from '../../../../testing/typescript-value.js';
import { compile } from '../../compile.js';

const DECLARED = `"use typeshade";
class Base { kind: 'a' | 'b' | 'c' = 'a'; seen(): f32 { return this.kind === 'b' ? 1. : this.kind === 'c' ? 2. : 0.; } }
class Sub extends Base { kind: 'b' = 'b'; e: f32 = 7.; own(): f32 { return this.kind === 'b' ? 1. : 0.; } }
class Two extends Base { kind: 'b' | 'c' = 'c'; e: f32 = 4.; }
class Last extends Two { kind: 'b' = 'b'; }
class Of<T> extends Base { kind: 'c' = 'c'; v!: T; }
const HELD: 'b' = 'b';
function picked(x: f32): 'b' | 'c' { return x > 1. ? 'c' : 'b'; }
class FromConst extends Base { kind: 'b' = HELD; }
class FromCall extends Base { kind: 'b' | 'c' = picked(1.5); }
class Built { kind: 'a' | 'b' | 'c'; constructor(k: 'a' | 'b' | 'c') { this.kind = k; } seen(): f32 { return this.kind === 'b' ? 1. : this.kind === 'c' ? 2. : 0.; } }
class AfterSuper extends Built { kind: 'b' = 'b'; constructor() { super('a'); } }
class OneProp extends Built { constructor(public kind: 'b') { super('a'); } }
class TwoProp extends Built { constructor(public kind: 'b' | 'c') { super('a'); } }
abstract class Shape { abstract readonly kind: 'a' | 'b'; isB(): f32 { return this.kind === 'b' ? 1. : 0.; } }
class Second extends Shape { readonly kind: 'b' = 'b'; q: f32 = 6.; }
function asBase(b: Base): f32 { return b.seen(); }
function asKey(k: 'a' | 'b' | 'c'): f32 { return k === 'b' ? 1. : 0.; }
`;

function runsAsTypeScript(body: string, declared = DECLARED): void {
  const source = `${declared}export function f(x: f32): f32 { ${body} }\n`;
  bothTake(source);
  const f = compileModule(compile(source).module!).fns['f']!;
  for (const x of [0.5, 2]) expect(f(x)).toBe(typescriptValue(source, 'f', [x]) as number);
}

describe('a subclass that declares a key field with fewer keys holds the key it writes', () => {
  it.each([
    ['read of the field', `const s = new Sub(); return s.kind === 'b' ? 1. : 2.;`],
    ['a method of the base', `return new Sub().seen();`],
    ['a method of the subclass', `return new Sub().own();`],
    ['passed as the base', `return asBase(new Sub());`],
    ['passed as a key', `const s = new Sub(); return asKey(s.kind);`],
    ['two keys', `return new Two().seen();`],
    ['two levels', `return new Last().seen();`],
    ['a generic class', `return new Of<f32>().seen();`],
    ['from a constant', `return new FromConst().seen();`],
    ['from a call', `return new FromCall().seen();`],
    ['after super', `return new AfterSuper().seen();`],
    ['a parameter property of one key', `return new OneProp('b').seen();`],
    [
      'a parameter property of two keys',
      `return new TwoProp('c').seen() + new TwoProp('b').seen();`,
    ],
    ['an abstract field', `return new Second().isB();`],
  ])('%s', (_, body) => {
    runsAsTypeScript(body);
  });
});

const KEYS = `"use typeshade";
type Wide = 'a' | 'b' | 'c';
type Few = 'b' | 'c';
function id(k: Wide): f32 { return k === 'b' ? 1. : k === 'c' ? 2. : 0.; }
function picked(x: f32): Few { return x > 1. ? 'c' : 'b'; }
`;

describe('a parameter property holds the keys inside its value', () => {
  it.each([
    [
      'a list',
      `class A { k: array<Wide, 2> = ['a', 'a']; seen(): f32 { return id(this.k[0]) * 10. + id(this.k[1]); } }
class S extends A { constructor(public k: array<Few, 2>) { super(); } }`,
      `return new S(['c', 'b']).seen();`,
    ],
    [
      'a record',
      `class A { k: Record<'x' | 'y', Wide> = { x: 'a', y: 'a' }; seen(): f32 { return id(this.k.x) * 10. + id(this.k.y); } }
class S extends A { constructor(public k: Record<'x' | 'y', Few>) { super(); } }`,
      `return new S({ x: picked(x), y: 'b' }).seen();`,
    ],
    [
      'three states',
      `class A { k: Wide | null | undefined = null; seen(): f32 { const k = this.k; return k === undefined ? 9. : k === null ? 8. : id(k); } }
class S extends A { constructor(public k: Few | null | undefined) { super(); } }`,
      `return new S(picked(x)).seen() * 100. + new S(null).seen() * 10. + new S(undefined).seen();`,
    ],
    [
      'an optional parameter',
      `class A { k?: Wide; seen(): f32 { const k = this.k; return k === undefined ? 9. : id(k); } }
class S extends A { constructor(public k?: Few) { super(); } }`,
      `return new S(picked(x)).seen() * 10. + new S().seen();`,
    ],
  ])('%s', (_, classes, body) => {
    runsAsTypeScript(body, `${KEYS}${classes}\n`);
  });
});

const HOLDERS = `${KEYS}type Slot = Wide | f32;
type FewSlot = Few | f32;
function few(k: Few): f32 { return k === 'c' ? 2. : 1.; }
function listed(): array<Few, 2> { return ['c', 'b']; }
class List { k: array<Wide, 2> = ['a', 'a']; seen(): f32 { return id(this.k[0]) * 10. + id(this.k[1]); } }
class Slots { k: Slot = 1.; seen(): f32 { const k = this.k; return typeof k === 'number' ? k + 50. : id(k); } }
class Maybe { k: Wide | null = null; seen(): f32 { const k = this.k; return k === null ? 9. : id(k); } }
class SlotList { k: array<Slot, 2> = [1., 1.]; seen(): f32 { const k = this.k[1]; return typeof k === 'number' ? k + 50. : id(k); } }
`;

describe('the keys inside a value that is no literal', () => {
  it.each([
    [
      'a list from a call',
      `class S extends List { k: array<Few, 2> = listed(); }`,
      `return new S().seen();`,
    ],
    [
      'a list that calls',
      `class S extends List { k: array<Few, 2> = [picked(1.5), 'b']; }`,
      `return new S().seen();`,
    ],
    [
      'an optional from a call',
      `class S extends Maybe { k: Few | null = picked(1.5); }`,
      `return new S().seen();`,
    ],
    [
      'a union that holds a key or a number',
      `class S extends Slots { constructor(public k: FewSlot) { super(); } }`,
      `const v: FewSlot = picked(x); return new S(v).seen() * 100. + new S(5.).seen();`,
    ],
    [
      'a union in an initializer',
      `class S extends Slots { k: FewSlot = picked(1.5); }
class N extends Slots { k: FewSlot = 3.; }`,
      `return new S().seen() * 100. + new N().seen();`,
    ],
    [
      'a list of unions',
      `class S extends SlotList { constructor(public k: array<FewSlot, 2>) { super(); } }`,
      `return new S([1., picked(x)]).seen();`,
    ],
    [
      'two lists beside a loop of the author',
      `class M extends List { k: array<Few, 2> = ['c', 'b']; }
class S extends M { n: f32 = 0.; constructor(public k: array<Few, 2>) { super(); for (let i = 0; i < 2; i++) { this.n += 1.; } } }`,
      `return new S(['b', picked(x)]).seen() * 100. + new M().seen();`,
    ],
  ])('%s', (_, classes, body) => {
    runsAsTypeScript(body, `${HOLDERS}${classes}\n`);
  });

  it('is taken where no code makes the class', () => {
    bothTake(
      `${HOLDERS}class S extends Slots { constructor(public k: FewSlot) { super(); } }\nexport function f(x: f32): f32 { return x; }\n`,
    );
  });

  it.each([
    [
      'a list of numbers that another class holds',
      `class S extends List { k: array<Few, 2> = listed(); }
class W { a!: array<u32, 2>; }`,
      `const u: array<u32, 2> = [u32(x), 2]; const w: W = { a: u }; return f32(u[0] + w.a[1]);`,
    ],
    [
      'the list that the caller reads afterwards',
      `class S extends List { constructor(public k: array<Few, 2>) { super(); } }`,
      `const l: array<Few, 2> = ['c', picked(x)]; const s = new S(l); const t = new S(l); return few(l[0]) * 1000. + few(l[1]) * 100. + s.seen() + t.seen();`,
    ],
    [
      'a union that a function passes on',
      `class S extends Slots { constructor(public k: FewSlot) { super(); } }
function g(v: FewSlot): f32 { return new S(v).seen() + (typeof v === 'number' ? 0. : few(v)); }`,
      `return g(picked(x)) * 100. + g(x);`,
    ],
  ])('leaves alone %s', (_, classes, body) => {
    runsAsTypeScript(body, `${HOLDERS}${classes}\n`);
  });

  it('refuses a write that the object and its caller would share', () => {
    bothRefuse(
      `${HOLDERS}class S extends List { constructor(public k: array<Few, 2>) { super(); } }
export function f(x: f32): f32 { const l: array<Few, 2> = ['c', 'b']; const s = new S(l); l[0] = 'b'; return s.seen(); }\n`,
      'TS8099',
      '"l" is stored in a second place here, and it is used after that. One object under two names is not supported yet (change 0142, stage 3). Store it where it is last used, or build a new object for the second place.',
    );
  });
});
