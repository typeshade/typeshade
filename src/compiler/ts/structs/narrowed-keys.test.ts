import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../core/oracle.js';
import { bothTake } from '../../../testing/both-halves.js';
import { typescriptValue } from '../../../testing/typescript-value.js';
import { compile } from '../compile.js';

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
function asBase(b: Base): f32 { return b.seen(); }
function asKey(k: 'a' | 'b' | 'c'): f32 { return k === 'b' ? 1. : 0.; }
`;

function runsAsTypeScript(body: string): void {
  const source = `${DECLARED}export function f(x: f32): f32 { ${body} }\n`;
  bothTake(source);
  const f = compileModule(compile(source).module!).fns['f']!;
  for (const x of [0.5, 0.8, 2]) expect(f(x)).toBe(typescriptValue(source, 'f', [x]) as number);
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
      'a switch',
      `const u = shape(x); switch (u.kind) { case 'a': return u.p; default: return u.q; }`,
    ],
  ])('%s', (_, body) => {
    runsAsTypeScript(body);
  });
});
