// Verifies: Rule 12.4 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 12.7, Rule 2.1 (docs/language-design.md; traced in reqs/).

import { describe, it, expect } from 'bun:test';
import { diagnosticsOf } from './diagnostics-fixtures.js';

describe('one mistake reads as one diagnostic across the two halves (Rule 12.4)', () => {
  const fn = (body: string, signature = 'x: f32, v: vec3, w: vec2', ret = 'f32'): string =>
    body.includes('function ')
      ? `"use typeshade"\n${body}\n`
      : `"use typeshade"\nexport function f(${signature}): ${ret} {\n${body}\n}\n`;
  const shown = (source: string): string[] =>
    diagnosticsOf(source).map((d) => `${d.source} ${String(d.code)}`);

  const cases: Readonly<Record<string, readonly [string, string]>> = {
    'a write to a const (TS2588)': [fn('  const y = x\n  y = 2.\n  return y'), 'typeshade TS8005'],
    'a write to a read-only resource (TS2588)': [
      'declare const u: uniform<f32>\nexport function f(): f32 {\n  u = 2.\n  return u\n}',
      'typeshade TS8005',
    ],
    'a write to a readonly field (TS2540)': [
      'class S {\n  readonly a: f32\n}\nexport function f(s: S): f32 {\n  let t = s\n  t.a = 1.\n  return t.a\n}',
      'typeshade TS8005',
    ],
    'one argument short (TS2554)': [
      'function g(a: f32, b: f32): f32 {\n  return a + b\n}\nexport function f(x: f32): f32 {\n  return g(x)\n}',
      'typeshade TS8019',
    ],
    'one argument too many (TS2554)': [
      'function g(a: f32): f32 {\n  return a\n}\nexport function f(x: f32): f32 {\n  return g(x, x)\n}',
      'typeshade TS8019',
    ],
    'a builtin one argument short (TS2554)': [fn('  return dot(v)'), 'typeshade TS8019'],
    'a Math member the compiler expands, an argument short (TS2554)': [
      fn('  return Math.hypot(x)'),
      'typeshade TS8003',
    ],
    'a Math member the compiler expands, an argument too many (TS2554)': [
      fn('  return Math.cbrt(x, x)'),
      'typeshade TS8003',
    ],
    'a vector constructor short of components (TS2769)': [
      fn('  return vec4(v)', 'v: vec3', 'vec4'),
      'typeshade TS8019',
    ],
    'an unknown name (TS2304)': [fn('  return colr'), 'typeshade TS8022'],
    'an unknown function (TS2304)': [fn('  return foo(x)'), 'typeshade TS8004'],
    'an unknown type (TS2304)': [
      'export function f(v: vec5): f32 {\n  return 1.\n}',
      'typeshade TS8002',
    ],
    'a name nothing declares, Date (TS2304)': [fn('  return Date.now()'), 'typeshade TS8022'],
    'a name of a later library (TS2583)': [fn('  const m = Map\n  return x'), 'typeshade TS8022'],
    'a name of the DOM (TS2584)': [fn('  const d = document\n  return x'), 'typeshade TS8022'],
    'a name of Node (TS2591)': [fn('  const d = process\n  return x'), 'typeshade TS8022'],
    'a function of Node (TS2591)': [fn('  const d = require("x")\n  return x'), 'typeshade TS8072'],
    'a type of Node (TS2591)': [
      'export function f(x: Buffer): f32 {\n  return 1.\n}',
      'typeshade TS8002',
    ],
    'a library type called (TS2693)': [fn('  return Number("1")'), 'typeshade TS8004'],
    'a library type read (TS2693)': [fn('  const o = Object\n  return x'), 'typeshade TS8022'],
    'a library type read through (TS2693)': [
      fn('  const k = Object.keys(x)\n  return x'),
      'typeshade TS8022',
    ],
    'a class base nothing declares (TS2304)': [
      'class C extends Date {\n  a: f32 = 1.\n}\nexport function f(x: f32): f32 {\n  return new C().a\n}',
      'typeshade TS8002',
    ],
    'an interface base nothing declares (TS2304)': [
      'interface I extends Date {\n  a: f32\n}\nexport function f(i: I): f32 {\n  return i.a\n}',
      'typeshade TS8002',
    ],
    'a new of a name nothing declares (TS2304)': [
      fn('  const d = new Date()\n  return x'),
      'typeshade TS8022',
    ],
    'an invariant option on a fragment struct field (TS2559)': [
      '"use typeshade"\ninterface O { a: location<0, vec4, { invariant: true }> }\n@fragment export function fs(): O { return { a: vec4(1.) }; }',
      'typeshade TS8010',
    ],
    'an invariant option on a bare fragment result (TS2559)': [
      '"use typeshade"\n@fragment export function fs(): location<0, vec4, { invariant: true }> { return vec4(1.); }',
      'typeshade TS8010',
    ],
    'an invariant option on a bare vertex result (TS2559)': [
      '"use typeshade"\n@vertex export function vs(): location<0, vec4, { invariant: true }> { return vec4(1.); }',
      'typeshade TS8020',
    ],
    'a new of a WGSL constructor (TS7009)': [
      fn('  const d = new vec3f(1.)\n  return x'),
      'typeshade TS8035',
    ],
    'a new of an enum (TS2351)': [
      'enum E {\n  A = 1,\n}\nexport function f(x: f32): f32 {\n  const d = new E()\n  return x\n}',
      'typeshade TS8035',
    ],
    'a new of an interface (TS2693)': [
      'interface I {\n  a: f32\n}\nexport function f(x: f32): f32 {\n  const d = new I()\n  return x\n}',
      'typeshade TS8035',
    ],
    'a new of the library’s Symbol (TS2351)': [
      fn('  const d = new Symbol()\n  return x'),
      'typeshade TS8035',
    ],
    'a new through globalThis (TS7017)': [
      fn('  const d = new globalThis.Date()\n  return x'),
      'typeshade TS8022',
    ],
    'a new of an abstract class (TS2511)': [
      'abstract class B {\n  a: f32 = 1.\n}\nexport function f(x: f32): f32 {\n  const d = new B()\n  return x\n}',
      'typeshade TS8035',
    ],
    'a swizzle out of range (TS2339)': [fn('  return v.w'), 'typeshade TS8022'],
    'a swizzle out of range with a suggestion (TS2551)': [
      fn('  return v.xyzw', 'v: vec3', 'vec4'),
      'typeshade TS8022',
    ],
    'a field the struct does not declare (TS2339)': [
      'class S {\n  a: f32\n}\nexport function f(s: S): f32 {\n  return s.b\n}',
      'typeshade TS8022',
    ],
    'a scalar returned for a vector (TS2322)': [
      fn('  return length(v)', 'v: vec3', 'vec3'),
      'typeshade TS8003',
    ],
    'the second of two returns (TS2740)': [
      fn('  if (x > 0.) {\n    return v\n  }\n  return x', 'x: f32, v: vec3', 'vec3'),
      'typeshade TS8003',
    ],
    'a vector returned for an entry output struct (TS2741)': [
      '"use typeshade"\ninterface C {\n  color: location<0, vec4>;\n}\n@fragment export function fs(): C {\n  return vec4(1.)\n}',
      'typeshade TS8003',
    ],
    'a vector declared as a scalar (TS2322)': [
      fn('  let s: f32 = v\n  return s'),
      'typeshade TS8003',
    ],
    'an argument of the wrong size to a user function (TS2345)': [
      'function g(p: vec3): vec3 {\n  return p\n}\nexport function f(w: vec2): vec3 {\n  return g(w)\n}',
      'typeshade TS8003',
    ],
    'an argument of the wrong size to a math builtin (TS2345)': [
      fn('  return cross(v, w)', 'v: vec3, w: vec2', 'vec3'),
      'typeshade TS8036',
    ],
    'the same at an overloaded builtin (TS2769)': [
      fn('  return mix(v, w, 0.5)', 'v: vec3, w: vec2', 'vec3'),
      'typeshade TS8036',
    ],
    'a failed overload and the return it poisons (TS2769, TS2322)': [
      fn('  return max(v, w)', 'v: vec3, w: vec2', 'vec3'),
      'typeshade TS8036',
    ],
    'the same through a local declared with no type': [
      fn('  const c = max(v, w)\n  return c', 'v: vec3, w: vec2', 'vec3'),
      'typeshade TS8036',
    ],
    'a value from an unknown function, through an operation, into a constructor (TS2345)': [
      fn('  const c = lerp(v, vec3(1.), 0.5)\n  return vec4(c * x, 1.)', 'x: f32, v: vec3', 'vec4'),
      'typeshade TS8004',
    ],
    'the same into a declared local (TS2322)': [
      fn(
        '  const c = lerp(v, vec3(1.), 0.5)\n  const e: vec3 = c * 2.\n  return e',
        'v: vec3',
        'vec3',
      ),
      'typeshade TS8004',
    ],
    'the same returned (TS2322)': [
      fn('  const c = lerp(v, vec3(1.), 0.5)\n  return c * x', 'x: f32, v: vec3', 'vec3'),
      'typeshade TS8004',
    ],
    'the same swizzled through a second local (TS2339)': [
      fn(
        '  const c = lerp(v, vec3(1.), 0.5)\n  const m = c * x\n  return m.xy',
        'x: f32, v: vec3',
        'vec2',
      ),
      'typeshade TS8004',
    ],
    'the same as a builtin argument (TS2345)': [
      fn('  const c = lerp(v, vec3(1.), 0.5)\n  return cross(c * 2., v)', 'v: vec3', 'vec3'),
      'typeshade TS8004',
    ],
    'the same compared with a vector (TS2365)': [
      fn('  const c = lerp(v, vec3(1.), 0.5)\n  return (c * 2.) < v', 'v: vec3', 'vec3b'),
      'typeshade TS8004',
    ],
    'a value from an unknown field, through an operation (TS2322)': [
      '"use typeshade"\nclass Frame {\n  time: f32\n}\ndeclare const frame: uniform<Frame>\nexport function f(): vec3 {\n  const t = frame.tiem * 2.\n  const u: vec3 = t\n  return u\n}',
      'typeshade TS8022',
    ],
    'a value from a call one argument short, through an operation (TS2345)': [
      fn('  const c = clamp(x, 0.)\n  return vec4(c * 2., 1.)', 'x: f32', 'vec4'),
      'typeshade TS8019',
    ],
    'a scalar where a builtin wants the vector (TS2769, TS2322)': [
      fn('  return clamp(v, 0., 1.)', 'v: vec3', 'vec3'),
      'typeshade TS8036',
    ],
    'an unknown name TypeScript can correct (TS2552)': [
      fn('  return colr', 'color: f32'),
      'typeshade TS8022',
    ],
    'an unknown function TypeScript can correct (TS2552)': [
      fn('  return clmap(x, 0., 1.)'),
      'typeshade TS8004',
    ],
    'a field TypeScript can correct (TS2561)': [
      '"use typeshade"\ninterface C {\n  color: location<0, vec4>;\n}\n@fragment export function fs(): C {\n  return { colr: vec4(0.) };\n}',
      'typeshade TS8010',
    ],
    'a Math member TypeScript can correct (TS2551)': [
      fn('  return Math.sqr(x)'),
      'typeshade TS8022',
    ],
    'a method (TS2339)': [
      '"use typeshade"\nclass P {\n  x: f32;\n  len(): f32 {\n    return this.x;\n  }\n}\nexport function f(p: P): f32 {\n  return p.lne();\n}',
      'typeshade TS8035',
    ],
    'a name read above its declaration (TS2448)': [
      fn('  const z = q * 2.\n  const q = x\n  return z'),
      'typeshade TS8022',
    ],
    'a comparison of vectors of two sizes (TS2365, TS2322)': [
      fn('  return v < w', 'v: vec3, w: vec2', 'vec3b'),
      'typeshade TS8003',
    ],
    'a comparison of a vector and a scalar (TS2365, TS2322)': [
      fn('  return v < x', 'v: vec3, x: f32', 'vec3b'),
      'typeshade TS8003',
    ],
    'strict equality of vectors of two sizes (TS2367, TS2322)': [
      fn('  return v === w', 'v: vec3, w: vec2', 'vec3b'),
      'typeshade TS8003',
    ],
    'a logical not of a vector of floats (TS2322)': [
      fn('  return !v', 'v: vec3', 'vec3b'),
      'typeshade TS8003',
    ],
    'the uses of a local whose product the compiler refused (TS2339, TS2322)': [
      fn('  const t = v * w\n  const u = t * 2.\n  return u.x + t.y', 'v: vec3, w: vec2'),
      'typeshade TS8003',
    ],
    'a matrix of doubles scaled by a double (TS2322)': [
      fn('  const t = m * f64(2.)\n  return t', 'm: mat3<f64>', 'mat3<f64>'),
      'typeshade TS8003',
    ],
  };
  for (const [name, [body, only]] of Object.entries(cases)) {
    it(`${name}: ${only}`, () => {
      const source = body.startsWith('"use typeshade"') ? body : fn(body);
      expect(shown(source), source).toEqual([only]);
    });
  }

  it('each half still reports on its own when the halves are read unmerged', () => {
    const source = fn('  const y = x\n  y = 2.\n  return y');
    expect(
      diagnosticsOf(source, false)
        .map((d) => `${d.source} ${String(d.code)}`)
        .sort(),
    ).toEqual(['typescript 2588', 'typeshade TS8005']);
  });

  it('merges a new through a namespace of types, beside the refusal of its interface', () => {
    expect(
      shown(
        fn(
          'namespace N {\n  export interface I {\n    a: f32\n  }\n}\nexport function f(x: f32): f32 {\n  const d = new N.I()\n  return x\n}',
        ),
      ),
    ).toEqual(['typeshade TS8014', 'typeshade TS8035']);
  });

  it('keeps two mistakes as two diagnostics', () => {
    expect(shown(fn('  const f = x\n  f = clmap(f, 0., 1.)\n  return f'))).toEqual([
      'typeshade TS8005',
      'typeshade TS8004',
    ]);
  });

  it('keeps a second mistake that no failed value reaches', () => {
    expect(
      shown(
        fn(
          '  const c = lerp(v, vec3(1.), 0.5)\n  const bad: vec3 = x\n  return c',
          'x: f32, v: vec3',
          'vec3',
        ),
      ),
    ).toEqual(['typeshade TS8004', 'typeshade TS8003']);
  });

  it('keeps a typo inside a call to an unknown function as its own diagnostic', () => {
    expect(shown(fn('  return g(colr)'))).toEqual(['typeshade TS8004', 'typeshade TS8022']);
  });
});
