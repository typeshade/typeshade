import { describe, expect, it } from 'bun:test';
import { compile } from '../compiler/ts/compile.js';
import { ambientService } from './ambient-fixtures.js';

const TYPES = `interface I { v: f32; }
interface Len { readonly length: i32; }
class A { constructor(public v: f32) {} m(): f32 { return this.v; } }
class B extends A { constructor(v: f32, public w: f32) { super(v); } }
class Box<T> { constructor(public t: T) {} }
enum E { M, N }
type Al = A;
type Un = A | f32;
type AnyAl = any;
type UnknownAl = unknown;
const outer = vec2(1., 2.);
class P { t = vec2(1., 2.); }
class P2 { constructor(public x: f32) {} }
function dec(x: f32): (...a: any[]) => void { return () => {}; }
function isA<T>(x: T) { return x instanceof A; }
function saysA<T>(x: T): x is T & A { return x instanceof A; }
function same<T>(x: T): T { return x; }
function holds(x: boolean): asserts x {}
class Other { constructor(public t: A) {} }
function isO<X>(x: X) { return x instanceof Other; }
`;

const NO_CONSTRAINT = [
  ...['Q', 'Q = A', 'Q, A', 'Q, R', 'R, Q extends R', 'Q extends R, R', 'const Q'],
  ...['Q extends R, R extends S, S', 'Q extends A | R, R', 'Q extends any', 'Q extends unknown'],
];

const PARAMETERS = [
  ...NO_CONSTRAINT,
  ...['Q extends A', 'Q extends I', 'Q extends B', 'Q extends A | B', 'Q extends A & I'],
  ...['Q extends Al', 'Q extends Un', 'Q extends { v: f32 }', 'Q extends {}', 'Q extends object'],
  ...['Q extends f32', 'Q extends vec2', 'Q extends number', 'Q extends bool', 'Q extends E'],
  ...['Q extends never', 'Q extends undefined'],
  ...['Q extends Len', 'Q extends Box<A>', 'Q extends array<f32, 2>', 'Q extends f32[]'],
  ...['Q extends R, R extends A', 'A, Q extends A'],
  ...['Q extends f32 | R, R', 'Q extends any | R, R', 'Q extends A & R, R'],
  ...['Q extends unknown | R, R', 'Q extends AnyAl | R, R', 'Q extends Al | R, R'],
  ...['Q extends Q', 'Q extends (Q)', 'Q extends A | Q', 'Q extends Q | A', 'Q extends A | B | Q'],
  ...['Q extends f32 | Q', 'Q extends vec2 | Q', 'Q extends E | Q', 'Q extends undefined | Q'],
  ...['Q extends { v: f32 } | Q', 'Q extends Al | Q', 'Q extends Un | Q', 'Q extends AnyAl | Q'],
  ...[
    'Q extends any | Q',
    'Q extends unknown | Q',
    'Q extends UnknownAl | Q',
    'Q extends never | Q',
  ],
  ...['Q extends Missing | Q', 'Q extends A & Q', 'Q extends I & Q', 'Q extends never & Q'],
  ...['Q extends any & Q', 'Q extends f32 & bool & Q', 'Q extends Missing & Q'],
  ...['Q extends array<Q, 2>', 'Q extends Box<Q>', 'Q extends { t: Q }', 'Q extends keyof A'],
  ...[
    'Q extends Q[]',
    'Q extends Box<Q> | A',
    'Q extends array<Q, 2> | Q',
    'Q extends (v: Q) => f32',
  ],
  ...[
    'Q extends R, R extends Q',
    'Q extends R, R extends S, S extends Q',
    'Q extends R, R extends R',
  ],
  ...[
    'Q extends A | R, R extends B | Q',
    'Q extends A | R, R extends R',
    'Q extends R, R extends A | R',
  ],
];

const FOLLOWED = new Set([
  ...[
    'if (q.v == 1.) { return 1.; } return 0.;',
    'const b = q.v != 0.; return 0.;',
    'return (q as Q).v;',
  ],
  ...[
    'switch (i32(q.v)) { default: return 0.; }',
    'for (const e of xs) { return e.v; } return 0.;',
  ],
  ...['return q.v;', 'return (q).v;', 'return q.m();', 'return q.length;', 'return xs[0].v;'],
  ...['return xs[i].v;', 'return fs[0].v;', 'return ls[1].v;', 'const r = q; return r.v;'],
  ...[
    'const r: Q = q; return r.v;',
    'const { v } = q; return v;',
    'q.v = 1.; return 0.;',
    'return f32(q.v);',
    'return q!.v;',
  ],
]);

const READS = [
  ...['return q.v;', 'return (q).v;', 'return q.w;', 'return q.m();', 'return q.x;'],
  ...['return q.length;', 'return q.toString();', 'return xs[0].v;', 'return xs[i].v;'],
  ...[
    'return xs.length;',
    'return fs[0].v;',
    'return ls[1].v;',
    'return box.t.v;',
    'return box.v;',
  ],
  ...['const r = q; return r.v;', 'const r: Q = q; return r.v;', 'let r = q; r = q; return r.v;'],
  ...['const r = xs[0]; return r.v;', 'const r = q; const s = r; return s.v;'],
  ...[
    'const { v } = q; return v;',
    'const { v: k } = q; return k;',
    'const { v }: A = a; return v;',
  ],
  ...[
    'const q = a; return q.v;',
    '{ const q = a; return q.v; }',
    'for (const q of as) { return q.v; } return 0.;',
  ],
  ...['return ((q: A): f32 => q.v)(a);', 'return (<Q extends A>(q: Q): f32 => q.v)(a);'],
  ...['return (<Q>(q: Q): f32 => q.v)(a);', 'const f = (z: Q): f32 => z.v; return f(q);'],
  ...[
    'return q instanceof A ? q.v : 0.;',
    'if (q instanceof A) { const r = q; return r.v; } return 0.;',
  ],
  ...['return typeof q === "number" ? 0. : q.v;', 'return (q as unknown as A).v;', 'return a.v;'],
  ...[
    'if (q === a) { return q.v; } return 0.;',
    'return o.v;',
    'return p?.v ?? 0.;',
    'q.v = 1.; return 0.;',
  ],
  ...['if (isA(q)) { return q.v; } return 0.;', 'const ok = isA(q); return ok ? q.v : 0.;'],
  ...['return isA(q) && i > 0 ? q.v : 0.;', 'if (!isA(xs[0])) { return 0.; } return xs[0].v;'],
  ...[
    'if (saysA(q)) { return q.v; } return 0.;',
    'switch (true) { case isA(q): return q.v; } return 0.;',
  ],
  ...[
    'const r = same(q); return q.v;',
    'if (q.v == 1.) { return 1.; } return 0.;',
    'switch (i32(q.v)) { default: return 0.; }',
  ],
  ...[
    'const b = q.v != 0.; return 0.;',
    'return f32(q.v);',
    'return q!.v;',
    'return (q as Q).v;',
    'return (q satisfies Q).v;',
  ],
  ...[
    'for (const e of xs) { return e.v; } return 0.;',
    'for (const e of xs) { if (isA(e)) { return e.v; } } return 0.;',
  ],
  ...['switch (i) { case 0: let q = a; return q.v; default: q = a; return q.v; }'],
  ...['switch (i) { case 0: type Q = A; return 1.; default: const r: Q = a; return r.v; }'],
  ...['const f = (): f32 => { for (var q = a; i > 0;) { break; } return q.v; }; return f();'],
  ...[
    'const f = function q(): f32 { return q.v; }; return 0.;',
    'function q(): f32 { return 1.; } return q();',
  ],
  ...['try { return 0.; } catch (q) { return q.v; }', 'const { q } = { q: a }; return q.v;'],
  ...[
    'let ok = true; if ((ok &&= isA(q))) { return q.v; } return 0.;',
    'let no = false; if ((no ||= !isA(q))) { return 0.; } return q.v;',
  ],
  ...[
    'holds(isA(q)); return q.v;',
    'holds(q instanceof A); return q.v;',
    'const x = f32(q.v) + 1.; return x;',
    'let r = same(q); return r.v;',
  ],
  ...[
    'const r = q; if (isA(r)) { return r.v; } return 0.;',
    'const r = q; if (isA(q)) { return r.v; } return 0.;',
  ],
  ...['return un.v;', 'type Q = A; const r: Q = a; return r.v;', 'return array<Q, 1>(q)[0].v;'],
];

const HEAD =
  '(q: Q, a: A, xs: array<Q, 2>, fs: Q[], ls: readonly Q[], i: i32, box: Box<Q>, as: array<A, 2>, ' +
  'un: Q | A, p?: Q, ...o: Q[]): f32';

const CLASSES = [
  'class C0<T> { constructor(public t: T) {} m(): f32 { return this.t.v; } }',
  'class C1<T extends A> { constructor(public t: T) {} m(): f32 { return this.t.v; } }',
  'class C2<T> { t: T; constructor(t: T) { this.t = t; } m(): f32 { return this.t.v; } }',
  'class C3<T> { constructor(public t: T) {} m<T extends A>(t: T): f32 { return t.v; } }',
  'class C4<T> { constructor(public t: T) {} m<T>(t: A): f32 { return t.v; } }',
  'class C5<T> { constructor(public t: A, u: T) {} m(): f32 { return this.t.v; } }',
  'class C6<T> { constructor(public t: T) {} m(): f32 { const f = (): f32 => this.t.v; return f(); } }',
  'class C7<T> { constructor(public t: T) {} m(): f32 { return this.t instanceof A ? this.t.v : 0.; } }',
  'class C8<T> { constructor(public t: T) {} static m(): f32 { return 1.; } }',
  'class C9<T extends A | T> { constructor(public t: T) {} m(): f32 { return this.t.v; } }',
  'class C10<T> { t?: T; m(): f32 { return this.t.v; } }',
  'class C11<T> { constructor(public t: T) {} m(): f32 { const o = { t: new A(1.), g(): f32 { return this.t.v; } }; return o.g(); } }',
  'class C12<T> { constructor(private xs: array<T, 2>) {} m(): f32 { return this.xs[0].v; } }',
  'class C13<T> { constructor(public t: T) {} m(this: { t: A }): f32 { return this.t.v; } }',
  'class C14<T> { constructor(public t: T) {} m(): f32 { if (isA(this.t)) { return this.t.v; } return 0.; } }',
  'class C15<T> { constructor(public t: T) {} get w(): f32 { return this.t.v; } }',
  'class C16<T> { #t: T; constructor(t: T) { this.#t = t; } m(): f32 { if (this.#t instanceof A) { return this.#t.v; } return 0.; } }',
  'class C17<T> { #t: T; constructor(t: T) { this.#t = t; } m(): f32 { return isA(this.#t) ? this.#t.v : 0.; } }',
  'class C18<T> { #t: T; constructor(t: T) { this.#t = t; } m(): f32 { return this.#t.v; } }',
  'class C19<T> { constructor(public t: T) {} m(): f32 { if (this instanceof Other) { return this.t.v; } return 0.; } }',
  'class C20<T> { constructor(public t: T) {} m(): f32 { return isO(this) ? this.t.v : 0.; } }',
  'class C21<T> { constructor(public t: T) {} is(): this is Box<A> { return true; } m(): f32 { return this.is() ? this.t.v : 0.; } }',
  "class C22<T> { constructor(public t: T) {} m(): f32 { if (this['t'] instanceof A) { return this.t.v; } return 0.; } }",
  "class C23<T> { constructor(public ts: array<T, 2>) {} m(): f32 { return isA(this['ts'][0]) ? this.ts[0].v : 0.; } }",
  "class C24<T> { constructor(public t: T) {} m(k: 't'): f32 { return isA(this[k]) ? this.t.v : 0.; } }",
  'function d0<Q>(q: Q, s: f32 = outer.x): f32 { const outer: Q = q; return s; }',
  'function d1<Q>(q: Q, s: f32 = outer.x): f32 { var outer: Q = q; return s; }',
  'function d2<Q>(q: Q, f: () => f32 = () => outer.x): f32 { const outer: Q = q; return f(); }',
  'function d3<Q>(q: Q, s: f32 = outer.x): f32 { const outer: Q = q; return outer.x; }',
  'class D4 { constructor(public v: f32) {} m<Q>(q: Q, s: f32 = outer.x): f32 { const outer: Q = q; return s; } }',
  'class D5 { m<Q>(@dec(outer.x) outer: Q): f32 { return 1.; } }',
  'function d6<Q>(q: Q): f32 { class C extends P { static t: Q; m(): f32 { return this.t.x; } } return new C().m(); }',
  'class D7<Q> { static t: f32; constructor(public t: Q) {} m(): f32 { return this.t.x; } }',
  'function e0<Q>(r: Q): f32 { function h(r: P2): f32 { const o = { [r.x]: 1. }; return 1.; } return 1.; }',
  'function e1<Q>(r: Q): f32 { const h = (r: P2): f32 => { const o = { [r.x]: 1. }; return 1.; }; return 1.; }',
  'function e2<Q>(r: Q, o: any): f32 { function h(r: P2): f32 { const { [r.x]: z } = o; return 1.; } return 1.; }',
  'function e3<Q>(r: Q): f32 { function h(r: P2): f32 { @dec(r.x) class C {} return 1.; } return 1.; }',
  'function e4<Q>(r: P2): f32 { class C { [r.x]<Q>(r: Q): f32 { return 1.; } } return 1.; }',
  'function e5<Q>(r: P2): f32 { const o = { [r.x]<Q>(r: Q): f32 { return 1.; } }; return 1.; }',
  'function e6<Q>(r: Q): f32 { const o = { [r.x]: 1. }; return 1.; }',
];

const CODES: ReadonlySet<unknown> = new Set([2339, 2313]);

interface Verdicts {
  readonly typescript: ReadonlySet<string>;
  readonly compiler: ReadonlySet<string>;
}

function verdicts(lines: readonly string[]): Verdicts {
  const text = `"use typeshade";\n${TYPES}${lines.join('\n')}\n`;
  const first = text.split('\n').length - lines.length - 1;
  const key = (line: number, code: string): string => `${code} ${lines[line - first]}`;
  const service = ambientService();
  service.openDocument('a.shade.ts', text);
  const typescript = service
    .getDiagnostics('a.shade.ts')
    .filter((d) => d.source === 'typescript' && CODES.has(d.code))
    .map((d) => key(d.range.start.line, d.code === 2313 ? 'circular' : 'member'));
  const compiler = compile(text, { fileName: 'a.shade.ts' })
    .diagnostics.filter((d) => / extends itself: |, so a value of it has no "/.test(d.message))
    .map((d) => key(d.line - 1, d.message.includes('extends itself') ? 'circular' : 'member'));
  return { typescript: new Set(typescript), compiler: new Set(compiler) };
}

const extra = ({ typescript, compiler }: Verdicts): string[] =>
  [...compiler].filter((k) => !typescript.has(k));

describe("compile() refuses a type parameter only where TypeScript's checker does (Rule 12.7)", () => {
  for (const read of READS) {
    it(`over each parameter list, in "${read}"`, () => {
      const found = verdicts(PARAMETERS.map((p, i) => `function f${i}<${p}>${HEAD} { ${read} }`));
      expect(extra(found)).toEqual([]);
      const ofKind = (keys: ReadonlySet<string>, kind: string): string[] =>
        [...keys].filter((k) => k.startsWith(kind)).sort();
      expect(ofKind(found.compiler, 'circular')).toEqual(ofKind(found.typescript, 'circular'));
      if (!FOLLOWED.has(read)) return;
      const plain = NO_CONSTRAINT.map((p, i) => `member function f${i}<${p}>${HEAD} { ${read} }`);
      expect(plain.filter((k) => !found.typescript.has(k))).toEqual([]);
      expect(plain.filter((k) => !found.compiler.has(k))).toEqual([]);
    });
  }

  it('over the members of a class', () => {
    const found = verdicts(CLASSES);
    expect(extra(found)).toEqual([]);
    const missed = [...found.typescript].filter((k) => !found.compiler.has(k));
    expect(missed.map((k) => k.slice(0, 'member class C10'.length))).toEqual([
      'member class C9<',
      'member class C10',
      'member class C24',
    ]);
  });
});
