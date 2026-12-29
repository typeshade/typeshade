import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../../core/oracle.js';
import { bothHalves, bothRefuse, bothTake } from '../../../../testing/both-halves.js';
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

const JOINED = `"use typeshade";
type N = i32 | f32;
let n: i32 = 0;
function g(): i32 { n += 1; return 0; }
class Z { v: f32 = 1.; }
class Y { w: f32 = 1.; }
class E {
  q: f32 | bool | null = null;
  xs: array<f32 | bool | null, 1> = [null];
  r: f32 | bool | undefined;
  o: Z | Y | undefined;
  m: N = 2.;
  get k(): f32 | bool | null { n += 10; return this.q; }
}
class A { e?: E; }
class B { a?: A; }
function mk(x: f32): A { const a = new A(); if (x > 1.) { a.e = new E(); } return a; }
function deep(x: f32): B { const b = new B(); if (x > 0.8) { b.a = mk(x); } return b; }
function viaNull(x: f32) { if (x > 1.5) { return null; } return mk(x).e?.q; }
function viaUndefined(x: f32) { if (x < 0.) { return undefined; } return mk(x).e?.q; }
function bare(x: f32) { const e = new E(); if (x > 1.) { return; } return e.q; }
function orTrue(v: f32 | bool = true): f32 { return typeof v === 'number' ? 1. : 2.; }
function nullOrTrue(v: f32 | bool | null = true): f32 { return v === null ? 4. : 2.; }
function unsetOrTrue(v: f32 | bool | undefined = true): f32 { return v === undefined ? 4. : 2.; }
function orY(v: Z | Y | undefined = new Y()): f32 { return v === undefined ? 1. : v instanceof Y ? 2. : 3.; }
`;

describe('an absent state joins the tags of a union that has its own', () => {
  it.each([
    [
      'a ternary with null',
      'const t = x > 0. ? mk(x).e?.q : null; return t === undefined ? 1. : 2.;',
    ],
    [
      'a tested ternary',
      'const a = mk(x); return (x > 0. ? a.e?.q : undefined) === undefined ? 1. : 2.;',
    ],
    [
      'a tested ternary of a field',
      'const e = new E(); return (x > 1. ? undefined : e.q) === null ? 1. : 2.;',
    ],
    [
      'two unions of other states',
      'const a = mk(x); const e = new E(); return (x > 1. ? e.q : a.e?.r) === null ? 1. : 2.;',
    ],
    [
      'a named union stays apart',
      'const e = new E(); return (x > 1. ? e.m : undefined) === undefined ? 1. : 2.;',
    ],
    [
      'an index that writes state',
      'n = 0; const a = mk(x); const t = a.e?.xs[g()]; return f32(n);',
    ],
    [
      'a getter that writes state',
      'n = 0; const t = mk(x).e?.k; return f32(n) + (t === undefined ? 100. : 200.);',
    ],
    [
      'two links and an index',
      'n = 0; const t = deep(x).a?.e?.xs[g()]; return f32(n) + (t === undefined ? 100. : 200.);',
    ],
    [
      'an index in a loop body',
      'n = 0; let s = 0.; for (let i = 0.; i < 3.; i += 1.) { const a = mk(x); if (a.e?.xs[g()] === null) { s += 1.; } } return s * 10. + f32(n);',
    ],
    ['a result beside return null', 'return viaNull(x) === undefined ? 1. : 2.;'],
    ['a result beside return undefined', 'return viaUndefined(x) === undefined ? 1. : 2.;'],
    [
      'a result beside a bare return',
      'const t = bare(x); return t === null ? 1. : t === undefined ? 2. : 3.;',
    ],
    [
      'a while header',
      'const a = mk(x); let i = 0.; while (a.e?.q !== undefined && i < 3.) { i += 1.; } return i;',
    ],
    [
      'a for header',
      'const a = mk(x); let s = 0.; for (let i = 0.; a.e?.q === null && i < 2.; i += 1.) { s += 1.; } return s;',
    ],
    [
      'a getter in a while header',
      'n = 0; const a = mk(x); let i = 0.; while (a.e?.k === null && i < 3.) { i += 1.; } return i * 100. + f32(n);',
    ],
    [
      'an index in a while header',
      'n = 0; const a = mk(x); let i = 0.; while (a.e?.xs[g()] === null && i < 3.) { i += 1.; } return i * 10. + f32(n);',
    ],
    ['a default for undefined', 'return orTrue(mk(x).e?.r);'],
    ['a default beside null', 'return nullOrTrue(mk(x).e?.q);'],
    ['a default for a constant', 'const v = mk(x).e?.q; return nullOrTrue(v);'],
    ['a default for a ternary', 'const a = mk(x); return nullOrTrue(x > 0. ? a.e?.q : undefined);'],
    [
      'a default for a field',
      'const e = new E(); return unsetOrTrue(e.r) + unsetOrTrue(x > 1. ? e.r : undefined);',
    ],
    [
      'a default that makes an object',
      'const e = new E(); if (x > 1.) { e.o = new Z(); } return orY(e.o);',
    ],
    ['a default behind a constant', 'const v = mk(x).e?.o; return orY(v);'],
    [
      '?? of a field with null',
      'const a = mk(x); const b = new E(); const t = a.e?.q ?? b.q; return t === null ? 1. : 2.;',
    ],
    [
      '?? into a declared union',
      'const a = mk(x); const b = new E(); b.q = 3.; const t: f32 | bool | null = a.e?.q ?? b.q; return t === null ? 1. : 2.;',
    ],
    ['?? null', 'const t = mk(x).e?.o ?? null; return t === null ? 1. : 2.;'],
    ['?? undefined', 'const t = mk(x).e?.q ?? undefined; return t === undefined ? 1. : 2.;'],
  ])('%s', (_, body) => {
    const source = `${JOINED}export function f(x: f32): f32 { ${body} }\n`;
    bothTake(source);
    const f = compileModule(compile(source).module!).fns['f']!;
    for (const x of [0.5, 1.1, 2]) expect(f(x)).toBe(typescriptValue(source, 'f', [x]) as number);
  });
});

const DEFAULTED = `"use typeshade";
type NU = f32 | bool | undefined;
class C { v: f32 = 3.; }
class D { w: f32 = 5.; }
let cnt: f32 = 0.;
function bump(v: f32): f32 { cnt += 1.; return v; }
function by(x: f32): NU { cnt += 1.; if (x > 1.) { return x; } return undefined; }
class E { r: NU; o: C | D | undefined; }
function mE(x: f32): E { const e = new E(); if (x > 1.) { e.r = x; e.o = new D(); } return e; }
function num(n: NU): f32 { return typeof n === 'number' ? n : 3.; }
function so(n: C | D | undefined): f32 { return n === undefined ? 1. : n instanceof C ? n.v : n.w; }
function mkc(v: f32): C { const c = new C(); c.v = v; cnt += 1.; return c; }
function calls(n: NU = bump(8.)): f32 { return num(n); }
function reads(n: NU = cnt, q: f32 = 0.): f32 { return num(n) + 10000. * q; }
function writes(n: NU = bump(8.), q: f32 = 0.): f32 { return num(n) + 10000. * q; }
class K {
  t: f32;
  constructor(n: NU = cnt, q: f32 = 0.) { this.t = num(n) + 10000. * q; }
  m(n: NU = cnt, q: f32 = 0.): f32 { return num(n) + 10000. * q; }
}
`;

function runsAsWritten(body: string): void {
  const source = `${DEFAULTED}export function f(x: f32): f32 { cnt = 0.; ${body} }\n`;
  bothTake(source);
  const f = compileModule(compile(source).module!).fns['f']!;
  for (const x of [0.5, 2]) expect(f(x)).toBe(typescriptValue(source, 'f', [x]) as number);
}

describe('a default of a union parameter', () => {
  it.each([
    ['a literal', 'return calls(5.) + 100. * cnt;'],
    ['a boolean', 'return calls(true) + 100. * cnt;'],
    ['a sum', 'return calls(x + 1.) + 100. * cnt;'],
    ['a choice of numbers', 'return calls(x > 1. ? 5. : x) + 100. * cnt;'],
    ['a ?? that ends in a number', 'const e = mE(x); return calls(e.r ?? 5.) + 100. * cnt;'],
    ['an assertion', 'return calls(5. as NU) + 100. * cnt;'],
    ['a call that may give undefined', 'return calls(by(x)) + 100. * cnt;'],
    [
      'an earlier write beside a call',
      'const a = bump(1.); return a * 1000. + calls(by(x)) + 100. * cnt;',
    ],
  ])('is taken only for undefined: %s', (_, body) => runsAsWritten(body));

  it.each([
    ['a read, then a later write', 'const v = mE(x).r; return reads(v, bump(5.)) + 100. * cnt;'],
    ['a read of a field', 'const e = mE(x); return reads(e.r, bump(5.)) + 100. * cnt;'],
    ['a read after a call', 'return reads(by(x), bump(5.)) + 100. * cnt;'],
    ['a write, then a later read', 'const v = mE(x).r; return writes(v, cnt) + 100. * cnt;'],
    ['a write and a later write', 'const e = mE(x); return writes(e.r, bump(5.)) + 100. * cnt;'],
    [
      'a local function',
      'const h = (n: NU = cnt, q: f32 = 0.) => num(n) + 10000. * q; const v = mE(x).r; return h(v, bump(5.)) + 100. * cnt;',
    ],
    [
      'a closure',
      'let z = 1.; const h = (n: NU = bump(8.), q: f32 = 0.) => num(n) + 10000. * q + z; const v = mE(x).r; return h(v, cnt) + 100. * cnt;',
    ],
    ['a constructor', 'const v = mE(x).r; return new K(v, bump(5.)).t + 100. * cnt;'],
  ])('runs after the later arguments: %s', (_, body) => runsAsWritten(body));

  it.each([
    ['a method', 'const v = mE(x).r; return new K().m(v, bump(5.));'],
    ['a literal undefined before a read', 'return new K().m(undefined, bump(5.));'],
    [
      'an object union',
      'const o = mE(x).o; return h(o, bump(5.)); } function h(n: C | D | undefined = mkc(cnt), q: f32 = 0.): f32 { return so(n) + q;',
    ],
    [
      'an object union, mirrored',
      'const o = mE(x).o; return h(o, cnt); } function h(n: C | D | undefined = mkc(8.), q: f32 = 0.): f32 { return so(n) + q;',
    ],
  ])('is refused where it would run early: %s', (_, body) => {
    const halves = bothHalves(`${DEFAULTED}export function f(x: f32): f32 { ${body} }\n`);
    const early = expect.stringMatching(
      /^typeshade TS8099: .*would be read before that argument runs/,
    );
    expect(halves.compiler).toEqual([early]);
    expect(halves.editor).toEqual([early]);
  });
});

describe('a later argument that the default cannot change', () => {
  const H = 'function h(n: C | D = new D(), k: f32 = 1.): f32 { return so(n) * k; }';
  const E = 'function h(n: C | D | undefined = new D(), k: f32 = 1.): f32 { return so(n) * k; }';
  const P = 'function p(c: C, n: NU = bump(8.), k: f32 = 1.): f32 { return num(n) * k + c.v; }';
  it.each([
    ['a parameter', `return h(undefined, x); } ${H.slice(0, -2)}`],
    ['an operator', `return h(undefined, x * 2.); } ${H.slice(0, -2)}`],
    ['a negative literal', `return h(undefined, -1.); } ${H.slice(0, -2)}`],
    [
      'a field that was written',
      `const e = mE(x); e.o = new C(); return h(e.o, x * 2.); } ${E.slice(0, -2)}`,
    ],
    [
      'a parameter handed on',
      `return j(new C(), x); } ${E} function j(n: C | D | undefined, y: f32): f32 { return h(n, y * 2.);`,
    ],
    ['a builtin call', `const o = mE(x).o; return h(o, Math.abs(x)); } ${E.slice(0, -2)}`],
    [
      'a constructor',
      'return new J(undefined, x * 2.).t; } class J { t: f32; constructor(n: C | D = new D(), k: f32 = 1.) { this.t = so(n) * k; }',
    ],
    ['after an object', `return p(new C(), undefined, x + 1.) + 100. * cnt; } ${P.slice(0, -2)}`],
    [
      'two absent arguments',
      `return q(undefined, undefined, x); } function q(n: C | D = new D(), m: C | D = new C(), k: f32 = 1.): f32 { return (so(n) + so(m)) * k;`,
    ],
  ])('is taken: %s', (_, body) => runsAsWritten(body));

  const G = 'class G { z: f32 = 2.; get gz(): f32 { cnt += 1.; return this.z; } }';
  it.each([
    ['a getter that writes a module variable', 'cnt'],
    ['a getter that calls a function that writes', 'bump(1.)'],
  ])('is not %s', (_, write) => {
    const getter = write === 'cnt' ? G : G.replace('cnt += 1.;', 'bump(1.);');
    const halves = bothHalves(
      `${DEFAULTED}${getter}\nfunction p(c: C, n: f32 | bool = cnt, k: f32 = 1.): f32 { return num(n) + 100. * k; }\nexport function f(x: f32): f32 { const g = new G(); const r = mE(x).r; return p(new C(), r, g.gz); }\n`,
    );
    const early = expect.stringMatching(
      /^typeshade TS8099: .*would be read before that argument runs/,
    );
    expect(halves.compiler).toEqual([early]);
    expect(halves.editor).toEqual([early]);
  });
});

describe('a switch over typeof of a chain', () => {
  it('is refused', () => {
    bothRefuse(
      `${DEFAULTED}class A { e?: E; }\nexport function f(x: f32): f32 { const a = new A(); switch (typeof a.e?.r) { case 'number': return 1.; default: break; } return x; }\n`,
      'TS8099',
      'Unsupported expression "typeof a.e?.r".',
    );
  });
});
