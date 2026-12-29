import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../core/oracle.js';
import { bothTake } from '../../../testing/both-halves.js';
import { typescriptValue } from '../../../testing/typescript-value.js';
import { compile } from '../compile.js';

const DECLARED = `"use typeshade";
class Base { kind: 'a' | 'b' | 'c' = 'a'; set(k: 'a' | 'b' | 'c'): void { this.kind = k; } }
class Sub extends Base { kind: 'b' = 'b'; e: f32 = 7.; }
class Changed extends Base { kind: 'b' = 'b'; e: f32 = 7.; }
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
