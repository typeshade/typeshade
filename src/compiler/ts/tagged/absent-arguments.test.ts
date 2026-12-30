import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { takesAsTypeScript } from '../../../testing/typescript-value.js';

const HEAD = `"use typeshade";
let n: f32 = 0.;
let G: f32 = 0.;
function count(z: f32): f32 { n += 1.; return z; }
function above(k: f32): f32 | undefined { return k > 0. ? k : undefined; }
class Q { a: f32 = 0.; constructor(a: f32) { this.a = a; } }
`;
const program = (inA: string, inB: string, value: string): string =>
  `${HEAD}class A { v: f32 = 0.; ${inA} }
class B extends A { ${inB} }
function pick(k: f32): A { if (k > 2.) { return new B(); } return new A(); }
export function t(x: f32): f32 {
  n = 0.; G = 7.;
  const o = above(-1.); const p = above(2.);
  ${value}
}
`;
const m = (parameter: string, times = 1): string =>
  `m(${parameter}): f32 { return a * ${times.toFixed(1)}; }`;
const gives = (source: string, want: number) => takesAsTypeScript(source, 't', [3], want);

describe('an absent argument takes the default of the method that runs (#3388, Rule 8.9)', () => {
  it.each([
    ['left out', 'm()', 501],
    ['a written undefined', 'm(undefined)', 501],
    ['a name that is absent', 'm(o)', 501],
    ['a name that is there', 'm(p)', 202],
    ['a call that gives none', 'm(above(-x))', 501],
    ['one arm of a choice', 'm(x > 2. ? undefined : 4.)', 501],
    ['a number', 'm(4.)', 404],
  ])('%s', (_, call, want) => {
    const value = `return pick(x).${call} * 100. + pick(1.).${call};`;
    gives(program(m('a: f32 = 1.'), m('a: f32 = 5.'), value), want);
  });

  it.each([
    ['reads a module variable', 'a: f32 = 1.', 'a: f32 = G', 71],
    ['reads a variable that a parameter hides', 'given: f32 = 1.', 'a: f32 = G', 71],
    ['is an optional parameter of the base', 'a?: f32', 'a: f32 = 5.', 59],
    ['is an optional parameter of the class below', 'a: f32 = 1.', 'a?: f32', 91],
    ['is missing in the class below', 'a: f32 = 1.', '', 81],
  ])('a default that %s', (_, inA, inB, want) => {
    const body = (parameter: string): string => {
      const name = /^\w+/.exec(parameter)?.[0];
      return name === undefined ? '8.' : parameter.includes('?') ? `${name} ?? 9.` : name;
    };
    const method = (parameter: string): string =>
      `m(${parameter}): f32 { return ${body(parameter)}; }`;
    gives(program(method(inA), method(inB), 'return pick(x).m(o) * 10. + pick(1.).m();'), want);
  });

  it('runs a default that calls a function only where the argument is absent', () => {
    const value =
      'const r = pick(x).m(p) + pick(x).m(o) * 10. + pick(1.).m(o) * 100.; return r + n * 1000.;';
    gives(program(m('a: f32 = 1.'), m('a: f32 = count(4.)'), value), 1142);
  });

  it('takes an object', () => {
    const method = (a: number): string => `m(a: Q = new Q(${a.toFixed(1)})): f32 { return a.a; }`;
    gives(program(method(1), method(4), 'return pick(x).m() * 10. + pick(x).m(new Q(2.));'), 42);
  });

  it('fills each of several arguments', () => {
    const method = (b: number, c: number): string =>
      `m(a: f32, b: f32 = ${b.toFixed(1)}, c: f32 = ${c.toFixed(1)}): f32 { return a + b * 10. + c * 100.; }`;
    const value = 'return pick(x).m(1., o, p) + pick(x).m(1., p, o) * 1000.;';
    gives(program(method(2, 3), method(4, 3), value), 321241);
  });

  it('writes its object', () => {
    const method = (a: number): string => `m(a: f32 = ${a.toFixed(1)}): void { this.v += a; }`;
    gives(
      program(method(1), method(5), 'let r = pick(x); r.m(o); r.m(2.); r.m(); return r.v;'),
      12,
    );
  });

  it('keeps the class of the object where only the method below has a default', () => {
    const value = 'return pick(1.).m(count(6.)) + pick(x).m(count(6.)) * 100.;';
    gives(program(m('a: f32'), m('a: f32 = 5.', 10), value), 6006);
    gives(program(m('a: f32'), `m(a?: f32): f32 { return (a ?? 5.) * 10.; }`, value), 6006);
  });

  it('takes an argument that is there where the method below has no default', () => {
    const value =
      'const l = [4., 6.]; return pick(x).m(l[1]) + pick(x).m(count(3.)) + pick(x).m(x > 2. ? l[0] : 9.);';
    gives(program(m('a: f32 = 1.'), m('a: f32', 10), value), 130);
  });

  it('fills the arguments in their order', () => {
    const method = (a: string): string => `m(a: f32 = ${a}, b: f32 = G): f32 { return b; }`;
    const set = 'function set(v: f32): f32 { G = v; return v; }';
    const source = program(method('1.'), method('set(5.)'), 'return pick(x).m();');
    gives(source.replace('class Q', `${set}\nclass Q`), 5);
  });

  it('reads a module variable for one more parameter below', () => {
    const inB = 'm(a: f32 = 2., z: f32 = G): f32 { return a + z * 10.; }';
    gives(program('m(G: f32 = 1.): f32 { return G; }', inB, 'return pick(x).m();'), 72);
  });

  it('takes an object of a class below the parameter', () => {
    const more = `class R extends Q { b: f32 = 9.; }
function made(k: f32): Q { return new Q(k); }
function below(): R { return new R(3.); }`;
    const value = 'return pick(x).m(made(2.)) + pick(x).m(below()) * 10. + pick(x).m() * 100.;';
    const source = program(
      'm(a: Q = new Q(1.)): f32 { return a.a; }',
      'm(a: Q = made(4.)): f32 { return a.a; }',
      value,
    );
    gives(source.replace('class A', `${more}\nclass A`), 432);
  });

  it('refuses a method below that has no default', () => {
    bothRefuse(
      program(m('a: f32 = 1.'), m('a: f32'), 'return pick(x).m(o);'),
      'TS8099',
      '"A.m" runs "B.m" for a "B", which gives an argument another default, unlike the one it is ' +
        'called as. This is not supported yet: write both alike, or call it on a value typed "B" ' +
        '(Rule 8.9).',
    );
  });

  it('passes a plain argument that is always there as before', () => {
    const { result } = gives(
      program(m('a: f32 = 1.'), m('a: f32 = 5.'), 'return pick(x).m(x);'),
      3,
    );
    expect(result.wgsl).not.toContain('A_dispatch_method_m(self_: A, a: _opt_f32_');
    expect(result.wgsl).not.toContain('_given_');
  });
});

describe('a method picked by the object takes its own default for undefined (#3516)', () => {
  const read = 'return a ?? 2.;';
  const value = (call: string) => `return pick(x).${call} * 100. + pick(1.).${call};`;
  const declared = (parameter: string, body = read) => `m(${parameter}): f32 { ${body} }`;

  it.each([
    ['left out', 'm()', 701, 501],
    ['a written undefined', 'm(undefined)', 701, 501],
    ['a name that is absent', 'm(o)', 701, 501],
    ['a name that is there', 'm(p)', 202, 202],
  ])('%s', (_, call, other, same) => {
    const base = declared('a: f32 | undefined = 1.');
    gives(program(base, declared('a: f32 | undefined = 7.'), value(call)), other);
    gives(program(declared('a: f32 | undefined = 5.'), '', value(call)), same === 202 ? 202 : 505);
  });

  it('returns the whole optional from the chosen default', () => {
    const source = program(
      declared('a: f32 | undefined = 1.'),
      declared('a: f32 | undefined = 7.'),
      value('m(p)'),
    );
    expect(bothTake(source).result.wgsl).not.toContain('(*given).value');
  });

  it('with a flat union', () => {
    const body = 'return a === undefined ? 9. : typeof a === "number" ? a : 8.;';
    const source = program(
      declared('a: f32 | bool | undefined = 2.', body),
      declared('a: f32 | bool | undefined = true', body),
      'const u: f32 | bool | undefined = undefined; return pick(x).m(u) * 100. + pick(1.).m(u);',
    );
    gives(source, 802);
  });

  it('keeps a null that another default does not replace, and fills an argument left out', () => {
    const body = 'return a === null ? 3. : a;';
    const source = program(
      declared('a: f32 | null = 1.', body),
      declared('a: f32 | null = 7.', body),
      'return pick(x).m() + pick(x).m(null) * 10. + pick(1.).m() * 100.;',
    );
    gives(source, 137);
  });
});

describe('a parameter with the name of a module variable takes its own default (Rule 3.2, #3388)', () => {
  const reads = 'function d(q: f32 = G): f32 { return q; }\n';
  const body = (parameter: string, value: string): string =>
    `m(${parameter}): f32 { return ${value}; }`;
  it.each([
    ['in the class below', body('a: f32 = 1.', 'a'), body('G: f32 = 5.', 'G'), 51],
    [
      'in the base, beside a default that reads it',
      body('G: f32 = 1.', 'G'),
      body('a: f32 = G', 'a'),
      71,
    ],
    ['in both', body('G: f32 = 1.', 'G'), body('G: f32 = 5.', 'G'), 51],
    [
      'in both, beside moved code',
      body('G: f32 = 1.', 'G + d()'),
      body('G: f32 = 5.', 'G + d()'),
      128,
    ],
  ])('%s', (_, inA, inB, want) => {
    const source = program(inA, inB, 'return pick(x).m() * 10. + pick(1.).m();');
    gives(source.replace('class A', `${reads}class A`), want);
    const names = bothTake(source.replace('class A', `${reads}class A`)).result.module.funcs;
    expect(names.map((f) => f.name).filter((n) => !/^\w+$/.test(n))).toEqual([]);
  });
});
