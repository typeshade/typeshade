import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../../core/oracle.js';
import { bothTake } from '../../../../testing/both-halves.js';
import { typescriptValue } from '../../../../testing/typescript-value.js';
import { compile } from '../../compile.js';

const DECLARED = `"use typeshade";
type N = i32 | f32;
class C { v: f32 = 3.; }
class D { w: f32 = 5.; }
class E {
  r: i32 | f32 | undefined;
  o: C | D | undefined;
  q: C | D | null = null;
  m: N = 2.;
}
class A { e?: E; }
class B { a?: A; }
function mk(x: f32): A {
  const a = new A();
  if (x > 1.) {
    const e = new E();
    if (x > 1.4) { e.r = x; e.o = new C(); e.q = new C(); }
    a.e = e;
  }
  return a;
}
function deep(x: f32): B { const b = new B(); if (x > 0.8) { b.a = mk(x); } return b; }
function there(n: N | undefined): f32 { return n === undefined ? 1. : 2.; }
`;

describe('?. of a field that is a union with an absent state keeps that state', () => {
  it.each([
    ['=== undefined', 'const a = mk(x); return a.e?.r === undefined ? 1. : 2.;'],
    ['!== undefined', 'const a = mk(x); return a.e?.r !== undefined ? 1. : 2.;'],
    ['== null', 'const a = mk(x); return a.e?.r == null ? 1. : 2.;'],
    [
      'a constant that holds it',
      'const a = mk(x); const t = a.e?.r; return t === undefined ? 1. : t + 1.;',
    ],
    [
      'a declared union of the same states',
      'const a = mk(x); const t: C | D | undefined = a.e?.o; return t === undefined ? 1. : 2.;',
    ],
    [
      'instanceof on the value',
      'const a = mk(x); const t = a.e?.o; return t === undefined ? 1. : t instanceof C ? t.v : t.w;',
    ],
    ['two links', 'return deep(x).a?.e?.r === undefined ? 1. : 2.;'],
    ['a call before it', 'return mk(x).e?.o === undefined ? 1. : 2.;'],
    [
      'null beside the undefined of the chain',
      'const a = mk(x); const t = a.e?.q; return t === undefined ? 1. : t === null ? 2. : t instanceof C ? 3. : 4.;',
    ],
    ['=== null', 'const a = mk(x); return a.e?.q === null ? 1. : 2.;'],
    ['a union with no absent state', 'const a = mk(x); return there(a.e?.m);'],
  ])('%s', (_, body) => {
    const source = `${DECLARED}export function f(x: f32): f32 { ${body} }\n`;
    bothTake(source);
    const f = compileModule(compile(source).module!).fns['f']!;
    for (const x of [0.5, 1.1, 2]) expect(f(x)).toBe(typescriptValue(source, 'f', [x]) as number);
  });
});
