// Verifies: Rule 5.1, Rule 5.3, Rule 7.5 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const program = (body: string, header = 'let i = 0; i < 40; i++', top = ''): string =>
  `"use typeshade";
declare const a: storage<array<f32>>;
interface Pair { x: f32; y: f32 }
interface Loose { x?: f32 }
class Holder {
  x: f32;
  constructor(x: f32) { this.x = x; }
  set y(v: f32) { this.x = v; }
  times(y: f32): f32 { return this.x * y; }
}
function g(x: f32): f32 { return x * 2.; }
function d64(x: f64): f64 { return x; }
function dflt(x: f32 = 1.): f32 { return x; }
function scale(x: f32, by: f32 = 2.): f32 { return x * by; }
function twice(f: (x: f32, by?: f32) => f32, v: f32): f32 { return f(v) + f(v, v); }
function maybe(x?: f32): f32 { return x ?? 1.; }
${top}
export function t(p: f32, n: i32): f32 {
  let s = 0.;
  for (${header}) { ${body} }
  return s;
}`;

const marked = (text: string, cast: boolean): string =>
  text.replace(/<(\w+)>(?!\()/g, cast ? 'f32($1)' : '$1');

function readsAsCast(body: string, header?: string, top?: string): void {
  const bare = bothTake(program(marked(body, false), header, top)).result;
  const cast = bothTake(program(marked(body, true), header, top)).result;
  expect(bare.wgsl).toBe(cast.wgsl!);
  expect(bare.glsl).toEqual(cast.glsl);
}

describe('a loop counter with no written type in a place that takes a float (change 0207)', () => {
  it.each([
    ['a compound assignment', 's += <i>;'],
    ['each compound operator', 's -= <i>; s *= <i>; s /= <i> + 1.;'],
    ['an assignment', 's = <i>;'],
    ['a declaration with a written type', 'const q: f32 = <i>; s += q;'],
    ['a declaration that is optional', 'const q: f32 | undefined = <i>; s += q ?? 1.;'],
    ['a parameter', 's += g(<i>);'],
    ['a parameter with a default', 's += dflt(<i>);'],
    ['an optional parameter', 's += maybe(<i>);'],
    ['a parameter beside an omitted default', 's += scale(<i>) + scale(1., <i>);'],
    ['a value of function type, whose dropped argument runs', 's += twice(g, <i>);'],
    ['a value of function type with a default', 's += twice(scale, <i>);'],
    ['a local function with a default', 'const f = (x: f32, y: f32 = 3.) => x * y; s += f(<i>);'],
    ['a setter', 'const h = new Holder(1.); h.y = <i>; s += h.x;'],
    ['a seed', 's += random(<i>);'],
    ['a constructor parameter and a method parameter', 's += new Holder(<i>).times(<i>);'],
    ['a field of an object literal', 'const q: Pair = { x: <i>, y: 1. }; s += q.x;'],
    ['an optional field', 'const q: Loose = { x: <i> }; s += q.x ?? 1.;'],
    ['a field assignment', 'const h = new Holder(1.); h.x = <i>; h.x += <i>; s += h.x;'],
    ['a component assignment', 'let v = vec2f(1., 2.); v.x = <i>; v *= <i>; s += v.x;'],
    ['an array element', 'let l: array<f32, 2> = [1., 2.]; l[0] = <i>; s += l[0];'],
    ['a counted sum', 's += -<i> + 1.;'],
  ])('reads it as f32(i) in %s', (_label, body) => {
    readsAsCast(body);
  });

  it('reads it as f32(i) in a return of a written and of an inferred float result', () => {
    for (const result of [': f32', '']) {
      const top = `function first(n: i32)${result} {
  if (n < 0) { return 0.5; }
  for (let k = 0; k < n; k++) { if (k > 3) { return <k>; } }
  return 1.;
}`;
      const of = (cast: boolean) =>
        bothTake(program('s += first(n);', undefined, marked(top, cast)));
      expect(of(false).result.wgsl).toBe(of(true).result.wgsl!);
    }
  });

  it('shows the integer type in the editor', () => {
    expect(bothTake(program('s += i * 0.5;')).hover('i = 0')).toContain('let i: i32');
    const toLength = program('s += i * 0.5;', 'let i = 0; i < a.length; i++');
    expect(bothTake(toLength).hover('i = 0')).toContain('let i: u32');
  });

  it('reads it as f64(i) in an f64 place', () => {
    for (const body of [
      'const q: f64 = i; s += f32(q);',
      's += f32(d64(i));',
      's += f32(i * f64(0.5));',
      'let q = f64(0.5); q += i; s += f32(q);',
      's += f32(f64(i));',
    ]) {
      const bare = bothTake(program(body)).result.wgsl!;
      expect(bare).toContain('vec2<f32>(f32(i), 0.0)');
    }
    expect(bothTake(program('s += f32(i * f64(0.5));')).result.eval('t', [0, 0])).toBe(390);
  });

  it('carries the reading through +, -, * and unary minus to each counter', () => {
    readsAsCast('s += (<i> - 2) * 0.5;');
    readsAsCast('s += (<i> * <i>) * 0.5;');
    readsAsCast('s += -(<i> - 1) * 3 * p;');
    readsAsCast('s += g(<i> + 1);');
    const constants = 'const R = 2; class C { static readonly R = 2; }';
    readsAsCast('s += (<i> - R) * 0.5;', undefined, constants);
    readsAsCast('s += (<i> - C.R) * 0.5;', undefined, constants);
    readsAsCast('s += (<i> - R / 3) * 0.5;', undefined, constants);
    readsAsCast('s += (<i> - (p > 0. ? 1 : 2)) * 0.5;');
    readsAsCast('s += (<i> - select(1, 2, p > 0.)) * 0.5;');
  });

  it('refuses a "/" over the counter in a float position, and the edit it names compiles', () => {
    const say = (whole: string, cast: string): string =>
      `"${whole}" stands where a float is wanted, and the loop counter "i" is an integer, so the ` +
      `"/" does not say which division it is. Write "${cast}" for the float division.`;
    for (const [body, whole, cast] of [
      ['s += i / 2;', 'i / 2', 'f32(i) / 2'],
      ['s += (i / 2) * p;', 'i / 2', 'f32(i) / 2'],
      ['s = 3 / i;', '3 / i', '3 / f32(i)'],
      ['s += g(i / 2);', 'i / 2', 'f32(i) / 2'],
      ['const q: f32 = (i - 1) / 2; s += q;', '(i - 1) / 2', '(f32(i) - 1) / 2'],
      ['s += max(i / 3, p);', 'i / 3', 'f32(i) / 3'],
      ['s += vec2f(i / 3, p).x;', 'i / 3', 'f32(i) / 3'],
    ] as const) {
      bothRefuse(program(body), 'TS8003', say(whole, cast));
      bothTake(program(body.replace(whole, cast)));
    }
    for (const body of [
      'const d: f64 = i / 2; s += f32(d);',
      'let d = f64(0.); d += i / 2; s += f32(d);',
      's += f32(f64(i / 2));',
    ]) {
      bothRefuse(program(body), 'TS8003', say('i / 2', 'f64(i) / 2'));
      bothTake(program(body.replace('i / 2', 'f64(i) / 2')));
    }
  });

  it('keeps the integer division under a cast, and the float division beside a float', () => {
    expect(
      bothTake(program('s += f32(i / 2);', 'let i = 3; i < 4; i++')).result.eval('t', [0, 0]),
    ).toBe(1);
    expect(
      bothTake(program('s += i / 2.;', 'let i = 3; i < 4; i++')).result.eval('t', [0, 0]),
    ).toBe(1.5);
  });

  it('keeps the refusal of an annotated or cast counter, with its words', () => {
    const cannot = (operator: string, left: string, right: string): string =>
      `Type mismatch: cannot ${operator} ${left} and ${right} — no implicit int/float conversion. ` +
      `Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).`;
    for (const header of [
      'let i: i32 = 0; i < 40; i++',
      'let i = i32(0); i < 40; i++',
      'let i = n; i < 40; i++',
    ]) {
      bothRefuse(program('s += i * 0.5;', header), 'TS8003', cannot('*', 'i32', 'f32'));
      bothRefuse(program('s += i;', header), 'TS8003', cannot('+=', 'f32', 'i32'));
    }
  });

  it('keeps the refusal of the forms that change 0207 leaves out', () => {
    const cast = 'Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).';
    const beside = (operator: string, left: string, right: string): string =>
      `Type mismatch: cannot ${operator} ${left} and ${right} — no implicit int/float conversion. ${cast}`;
    for (const body of [
      'const k = i - 2; s += k * 0.5;',
      's += (i % 2) * 0.5;',
      's += (i & 1) * 0.5;',
      's += abs(i - 2) * 0.5;',
      's += (p > 0. ? i : 0) * 0.5;',
      's += select(i, 0, p > 0.) * 0.5;',
    ]) {
      bothRefuse(program(body), 'TS8003', beside('*', 'i32', 'f32'));
    }
    bothRefuse(program('let t = 2; s += t * i;'), 'TS8003', beside('+=', 'f32', 'i32'));
    bothRefuse(
      program('s += 1.;', 'let i = 0; i < p; i++'),
      'TS8003',
      beside('compare', 'i32', 'f32'),
    );
    bothRefuse(
      program('const l = [i, 1.5]; s += l[0];'),
      'TS8002',
      '"const l" takes its type from its list, whose elements must share one type: element 0 is i32 and element 1 is f32.',
    );
    bothRefuse(
      program('const l: array<f32, 2> = [i, 1.5]; s += l[0];'),
      'TS8003',
      'array<f32, 2> element 0 must be f32, got i32. There is no implicit conversion; cast it.',
    );
  });

  it('keeps the refusal of seven more forms that have one meaning', () => {
    const top = `function id<T>(a: T, b: T): T { return a; }
function unsigned(x: f32 | u32): f32 { return f32(x); }
function sized(x: f32 | vec2f): f32 { return 1.; }
function over(x: f32): f32;
function over(x: vec2f): f32;
function over(x: f32 | vec2f): f32 { return 1.; }`;
    const refused = (body: string, message: string): void =>
      void bothRefuse(program(body, undefined, top), 'TS8003', message);
    refused('s += id(i, 0.5);', 'Argument 2 of "id" type mismatch.');
    refused('s += sized(i);', 'Argument 1 of "sized" type mismatch.');
    refused('s += over(i);', 'Argument 1 of "over" type mismatch.');
    refused('s += unsigned(i);', 'Argument 1 of "unsigned" type mismatch.');
    refused(
      'let o: f32 | undefined; if (p > 1.) { o = 1.; } s += o ?? i;',
      '"??" gives f32 from "o" and i32 from "i", and a value has one type.',
    );
    refused(
      'const v = array<f32, 2>(i, 1.); s += v[0];',
      'array<f32, 2> element 0 must be f32, got i32. There is no implicit conversion; cast it.',
    );
    refused(
      's += i! * 0.5;',
      'Type mismatch: cannot * i32 and f32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).',
    );
  });

  it('keeps the integer where a union, an overload or a generic parameter takes it', () => {
    const top = `function u(x: f32 | i32): i32 { return i32(x) + 1; }
function o(x: f32): f32; function o(x: i32): f32; function o(x: f32 | i32): f32 { return f32(x); }
function id<T extends f32 | i32>(x: T): T { return x; }`;
    for (const body of ['s += f32(u(i));', 's += o(i);', 's += f32(id(i));', 's += a[i];']) {
      const { wgsl } = bothTake(program(body, undefined, top)).result;
      const cast = bothTake(program(body, 'let i: i32 = 0; i < 40; i++', top)).result;
      expect(wgsl).toBe(cast.wgsl!);
    }
  });

  it('reads a captured counter, and not a name that shadows it', () => {
    readsAsCast('const f = (x: f32): f32 => x * <i>; s += f(p);');
    readsAsCast('const f = (): f32 => <i>; s += f();');
    readsAsCast('const l: array<f32, 2> = [1., p]; s += l.map((x) => x * <i>)[1];');
    bothTake(program('{ const i = 0.25; s += i * 0.5; }'));
    bothRefuse(
      program('{ const i: i32 = 2; s += i * 0.5; }'),
      'TS8003',
      'Type mismatch: cannot * i32 and f32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).',
    );
  });
});
