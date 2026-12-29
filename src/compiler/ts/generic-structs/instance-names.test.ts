import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../core/oracle.js';
import { bothTake } from '../../../testing/both-halves.js';
import { compile } from '../compile.js';
import { hostFace } from '../host-face.js';

const SHAPES = `
class A_B { v: f32 = 1.; }
class C { v: f32 = 2.; }
class A { v: f32 = 3.; }
class B_C { v: f32 = 4.; }
`;
const PAIR = 'class P<T, U> { a: T; b: U; constructor(a: T, b: U) { this.a = a; this.b = b; } }\n';
const BOX = 'class P<T> { a: T; constructor(a: T) { this.a = a; } }\n';
const SUM = '(p.a.v + p.b.v) * 10. + q.a.v + q.b.v';

const PROGRAMS: readonly (readonly [string, string, number])[] = [
  [
    'two instances whose type arguments join to one name',
    `${SHAPES}${PAIR}function s(p: P<A, B_C>, q: P<A_B, C>): f32 { return ${SUM}; }
export function f(): f32 {
  return s(new P<A, B_C>(new A(), new B_C()), new P<A_B, C>(new A_B(), new C()));
}`,
    73,
  ],
  [
    'the same two in a namespace',
    `${SHAPES}namespace N { export ${PAIR}}
export function f(): f32 {
  const p = new N.P<A, B_C>(new A(), new B_C());
  const q = new N.P<A_B, C>(new A_B(), new C());
  return ${SUM};
}`,
    73,
  ],
  [
    'the same two as base classes',
    `${SHAPES}${PAIR}class Q extends P<A, B_C> { constructor() { super(new A(), new B_C()); } }
class R extends P<A_B, C> { constructor() { super(new A_B(), new C()); } }
export function f(): f32 { const p = new Q(); const q = new R(); return ${SUM}; }`,
    73,
  ],
  [
    'instances of two classes whose names and types join to one name',
    `${SHAPES}${PAIR}class P_A<T> { b: T; constructor(b: T) { this.b = b; } }
export function f(): f32 {
  return new P<A, B_C>(new A(), new B_C()).a.v * 10. + new P_A<B_C>(new B_C()).b.v;
}`,
    34,
  ],
  [
    'an instance beside a class with its name',
    `${BOX}class P_f32 { b: f32 = 7.; }
export function f(): f32 { return new P<f32>(2.).a * 10. + new P_f32().b; }`,
    27,
  ],
  [
    'instances over two keys and a number, beside a class with the name of one',
    `${BOX}type K = 'a' | 'b';
type Q = 'c' | 'd';
class P_key_1a_1b { b: f32 = 7.; }
export function f(): f32 {
  const k: K = 'b'; const q: Q = 'd';
  const key = new P<K>(k); const other = new P<Q>(q); const n = new P<u32>(u32(3));
  return (key.a === 'b' ? 100. : 200.) + (other.a === 'd' ? 10. : 20.) + f32(n.a) + new P_key_1a_1b().b;
}`,
    120,
  ],
];

describe('each instance of a generic class has a struct name of its own', () => {
  for (const [name, body, value] of PROGRAMS) {
    it(name, () => {
      const source = `"use typeshade";\n${body}`;
      bothTake(source);
      expect(compileModule(compile(source).module!).fns['f']!()).toBe(value);
    });
  }

  it('gives an instance the name of an alias that only names it', () => {
    const source = `"use typeshade";
export ${BOX}export type P_f32 = P<f32>;
export function g(p: P_f32): P_f32 { return new P<f32>(p.a + 1.); }`;
    bothTake(source);
    expect(compile(source).wgsl!.match(/struct \w+/g)).toEqual(['struct P_f32']);
    expect(
      hostFace(source, { fileName: '/app/m.shade.ts', runtime: 'typeshade/runtime' }).view,
    ).toContain('export type P_f32 = { a: f32 };');
  });

  it('keeps apart an instance and an object type with its name', () => {
    const source = `"use typeshade";
${BOX}type P_f32 = { b: f32 };
export function f(): f32 { const q: P_f32 = { b: 3. }; return new P<f32>(2.).a * 10. + q.b; }`;
    bothTake(source);
    expect(compileModule(compile(source).module!).fns['f']!()).toBe(23);
  });

  it('keeps the joined name where nothing else has it', () => {
    const { wgsl } = compile(`"use typeshade";
${BOX}export function f(): f32 { return new P<f32>(2.).a + new P<f32>(3.).a; }`);
    expect(wgsl!.match(/struct \w+/g)).toEqual(['struct P_f32']);
  });
});
