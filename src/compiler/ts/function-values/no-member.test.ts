import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { agreesWithTypeScript } from '../../../testing/typescript-value.js';

const DECLARED = `interface P { k: f32 }
interface N { p: P; q: array<f32, 2> }
class K { k: f32 = 1.; }
type U = { kind: 'a'; x: f32 } | { kind: 'b'; y: f32 };
type T1 = (a: f32) => f32;
let n = 0.;
function next(): f32 { n += 1.; return n; }
`;

const RESULTS: readonly (readonly [string, string])[] = [
  ['P', '.k'],
  ['N', '.p.k'],
  ['K', '.k'],
  ['U', ".kind == 'a' ? 1. : 2."],
  ['P | undefined', '?.k ?? 0.'],
  ['f32 | undefined', ' ?? 0.'],
  ['vec3', '.x'],
  ['mat2x2', '[0].x'],
  ['array<f32, 3>', '[1]'],
  ['array<P, 2>', '[1].k'],
  ['T1', '(1.)'],
  ['boolean', ' ? 1. : 2.'],
  ['i32', ' == 1 ? 1. : 2.'],
  ['f32', ''],
];

const BODIES: readonly (readonly [string, string])[] = [
  ['a statement', 'b.f(p);'],
  ['a statement whose argument is a choice', 'b.f(p.k > 0. ? p : { k: next() });'],
  ['a statement on a chosen holder', 'const h = p.k > 0. ? b.f : b.f; h(p);'],
  ['a returned call', 'return b.f(p);'],
  ['the body of an arrow function', 'const h = (): void => b.f(p); h();'],
  ['the head of a loop', 'for (let i = 0; i < 3; b.f(p)) { i++; }'],
  ['a statement of a loop', 'for (let i = 0; i < 3; i++) { b.f(p); }'],
];

const HELD: readonly (readonly [string, string, string])[] = [
  ['a variable', 'const h: () => U = g;', 'h()'],
  ['a field', 'const b: B = { f: g };', 'b.f()'],
  [
    'a parameter that holds an arrow function',
    "const b: B = { f: () => ({ kind: 'b', y: 1. }) };",
    'through(b)',
  ],
];

const READS: readonly (readonly [string, string])[] = [
  ['===', "return r.kind === 'a' ? 1. : 2.;"],
  ['a narrowed field', "if (r.kind === 'b') { return r.y; } return r.x + 5.;"],
  ['!==', "if (r.kind !== 'b') { return 3.; } return 4.;"],
];

const NO_VALUE: readonly (readonly [string, string])[] = [
  ['array<f32>', 'b.f()[0]'],
  ['A', 'b.f().a[0]'],
  ['atomic<u32>', 'f32(atomicLoad(b.f()))'],
  ['sampler', 'textureSampleLevel(t, b.f(), vec2(0., 0.), 0.).x'],
  ['texture_2d<f32>', 'textureLoad(b.f(), vec2i(0, 0), 0).x'],
];

const WRONG: readonly (readonly [string, string, string])[] = [
  ['b.f(true)', 'TS8003', 'Argument 1 of "b.f" type mismatch.'],
  ['b.f()', 'TS8019', '"b.f" expects 1 argument(s), got 0.'],
  ['b.f(1., 2.)', 'TS8019', '"b.f" expects 1 argument(s), got 2.'],
];

describe('a call through a function type that no function of the program has', () => {
  it.each(RESULTS)('takes a result of type %s (#3536)', (type, use) => {
    agreesWithTypeScript(
      'return 1.;',
      `${DECLARED}type R = (i: f32) => ${type};
interface B { f: R }
function u(b: B): f32 { return (b.f(next()))${use}; }
`,
    );
  });

  it.each(BODIES)('takes a result of type void in %s (#3536)', (_, body) => {
    agreesWithTypeScript(
      'return 1.;',
      `${DECLARED}type V = (p: P) => void;
interface B { f: V }
function u(b: B, p: P): void { ${body} }
`,
    );
  });

  it.each(READS)('leaves the member of a union open in %s', (_, read) => {
    agreesWithTypeScript(
      'return 1.;',
      `${DECLARED}interface B { f: () => U }
function u(b: B): f32 { const r = b.f(); ${read} }
`,
    );
  });

  it.each(
    HELD.flatMap(([holder, held, call]) =>
      READS.map(([how, read]) => [holder, how, held, call, read] as const),
    ),
  )(
    'does not decide the member of a union that %s gives, read with %s',
    (_, __, held, call, read) => {
      agreesWithTypeScript(
        `${held} const r = ${call}; ${read}`,
        `${DECLARED}interface B { f: () => U }
function g(): U { return { kind: 'b', y: 1. }; }
function through(b: B): U { const r = b.f(); return r; }
`,
      );
    },
  );

  it('takes an object of a class below as the object of the base', () => {
    agreesWithTypeScript(
      'return 1.;',
      `class A {
  r: f32 = 1.;
  w: (q: A) => f32;
  constructor(w: (q: A) => f32) { this.w = w; }
  t(): f32 { return this.w(this); }
}
class D extends A { v: f32 = 1.; }
function u(d: D): f32 { return d.t(); }
`,
    );
  });

  it('keeps the name of a function that the author wrote', () => {
    const { result } = bothTake(`"use typeshade";
interface B { f: () => void }
function no_function(): f32 { return 4.; }
function u(b: B): void { return b.f(); }
export function f(): f32 { return no_function(); }`);
    expect(result.wgsl).toContain('fn no_function() -> f32');
  });

  it.each(NO_VALUE)('refuses a result of type %s, which has no value', (type, use) => {
    const call = /b\.f\(\)/.exec(use)![0];
    bothRefuse(
      `"use typeshade";
interface A { a: array<f32> }
declare const t: texture_2d<f32>;
type R = () => ${type};
interface B { f: R }
function u(b: B): f32 { return ${use}; }
export function f(): f32 { return 1.; }`,
      'TS8099',
      `"${call}" calls a function value, and no function of this program has its type. The call ` +
        `would give ${type}, and no value of that type can stand for its result. This is not ` +
        'supported yet. Hold a function of that type, or remove the call.',
    );
  });

  it.each(WRONG.flatMap((wrong) => ['void', 'f32', 'P'].map((type) => [...wrong, type] as const)))(
    'checks the arguments of %s (%s %s) with a result of type %s',
    (call, code, text, type) => {
      bothRefuse(
        `"use typeshade";
interface P { k: f32 }
interface B { f: (a: f32) => ${type} }
function u(b: B): void { ${call}; }
export function f(): f32 { return 1.; }`,
        code,
        text,
      );
    },
  );

  it('refuses an object of the base where the type takes one of a class below', () => {
    bothRefuse(
      `"use typeshade";
class A { r: f32 = 1.; }
class D extends A { v: f32 = 1.; }
interface B { f: (d: D) => f32 }
function u(b: B, a: A): f32 { return b.f(a); }
export function f(): f32 { return 1.; }`,
      'TS8003',
      'Argument 1 of "b.f" type mismatch. "D" extends "A", and a "A" has none of the fields "D" adds.',
    );
  });
});
