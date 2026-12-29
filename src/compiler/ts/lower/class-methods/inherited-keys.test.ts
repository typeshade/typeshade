import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../../core/oracle.js';
import { bothTake } from '../../../../testing/both-halves.js';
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
