import { describe, expect, it } from 'bun:test';
import { compile } from '../../../compiler/ts/compile.js';
import { compileModule } from '../../oracle.js';
import { grad, type GradOptions } from '../grad.js';
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../ir/nodes.js';
import { boolT, f32T } from '../../ir/types.js';
import { mapStmt } from '../opt/ir-transform.js';

const MODES = ['forward', 'reverse'] as const;

function moduleOf(source: string): ModuleDecl {
  const { module, diagnostics } = compile(`"use typeshade";\n${source}`);
  expect(diagnostics).toEqual([]);
  return module!;
}

function derivative(source: string, at: number, options: GradOptions): unknown {
  const made = grad(moduleOf(source), 'f', 'x', options);
  const run = compileModule(made.module).fns[made.name]!;
  const got = options.mode === 'reverse' ? run(at, 1) : run(at);
  return options.mode === 'reverse' ? (got as { x: number }).x : got;
}

function refusal(source: string, options: GradOptions): string {
  try {
    derivative(source, 1, options);
  } catch (e) {
    return (e as Error).message.split('\n')[0]!;
  }
  return 'taken';
}

const HELPERS = `let kept: f64 = 0.;
class Sum {
  a: f64 = 0.;
  b: f32 = 0.;
  static last: f64 = 0.;
  static put(v: f64): void { Sum.last = v; }
  add(v: f64): void { this.a += v; }
  twice(v: f64): void { this.add(v); this.add(v); }
  grown(v: f64): bool { this.a += v; return v < 0.; }
  note(v: f64): void { this.b = f32(v); }
  clear(): void { this.a = 4.; this.b = 2.; }
}
function square(a: f64): f64 { return a * a; }
function narrowed(a: f64): f32 { return f32(a) * 2.; }
function inside(a: f32): f32 { return f32(exp(f64(a))); }
function store(v: f64): void { kept = v; }
function stored(): f32 { return f32(kept); }
function second(a: f64, b: f64): f64 { return b; }
function chosen(a: f64, b: f32): f32 { return a > 1. ? b * b : b; }
function forgotten(): f32 { kept = 2.; return 1.; }
`;
const NEW_SUM = 'const p = new Sum();';

const lost = (fn: string, from: string, to: string): string =>
  `typeshade [SD0118]: grad cannot differentiate this function — "${fn}" converts a value that ` +
  `depends on the parameter from ${from} to ${to}; grad carries a derivative through f32, ` +
  `float-vector and float-matrix values only`;

const LOST = lost('f', 'f64', 'f32');

const TWICE = 'const d = f32(f64(x) * 2.);';
const HELD = 'let d = f32(f64(x) * 2.);';
const TURNS = 'let d = 0.; let y = 0.; for (let i = 0; i < 3; i++)';
const PAIR = 'let v = vec2(1.); v.x = f32(f64(x));';

describe.each(MODES)('grad (%s): a derivative that an f64 would lose is refused', (mode) => {
  it.each([
    ['a conversion', 'return f32(f64(x) * x);', LOST],
    ['an f32 widened beside a double', 'const a: f64 = 2.; return f32(a * x);', LOST],
    ['a math function', 'return f32(exp(f64(x)));', LOST],
    [
      'a variable that a loop reads before it writes it',
      'let s: f64 = 0.; let y = 0.; for (let i = 0; i < 3; i++) { y += f32(s); s += f64(x); } return y;',
      LOST,
    ],
    ['a lane', 'let v = vec2f64(0.); v.x = f64(x) * x; return f32(v.x);', LOST],
    ['a vector', 'return vec3(vec3f64(vec3(x)) * 2.).x;', lost('f', 'vec3<f64>', 'vec3<f32>')],
    [
      'a matrix',
      'return mat2(mat2<f64>(mat2(x, 0., 0., x)))[0].x;',
      lost('f', 'mat2x2<f64>', 'mat2x2<f32>'),
    ],
    ['the result of a helper', 'return f32(square(f64(x)));', LOST],
    ['a helper that takes a double', 'return narrowed(f64(x));', lost('narrowed', 'f64', 'f32')],
    ['a helper that takes an f32', 'return x + inside(x);', lost('inside', 'f64', 'f32')],
    ['a method that writes a field', `${NEW_SUM} p.add(f64(x) * x); return f32(p.a);`, LOST],
    ['a method that calls it', `${NEW_SUM} p.twice(f64(x) * x); return f32(p.a);`, LOST],
    [
      'a method that writes and gives back a flag',
      `${NEW_SUM} const small = p.grown(f64(x) * x); return small ? 0. : f32(p.a);`,
      LOST,
    ],
    [
      'an f32 field that a method converts',
      `${NEW_SUM} p.note(f64(x) * x); return p.b;`,
      lost('Sum_note', 'f64', 'f32'),
    ],
    [
      'a variable that a closure writes',
      'let s: f64 = 0.; const add = (v: f64): void => { s += v; }; add(f64(x) * x); return f32(s);',
      LOST,
    ],
    [
      'a variable that a callback writes',
      'let s: f64 = 0.; const xs: array<f64, 2> = [f64(x), f64(x) * x]; xs.forEach((y) => { s += y; }); return f32(s);',
      LOST,
    ],
    ['a module variable that a helper writes', 'store(f64(x) * x); return f32(kept);', LOST],
    [
      'a module variable that a helper reads',
      'kept = f64(x) * x; return stored();',
      lost('stored', 'f64', 'f32'),
    ],
    [
      'a module variable that two helpers share',
      'store(f64(x) * x); return stored();',
      lost('stored', 'f64', 'f32'),
    ],
    ['a static field', 'Sum.put(f64(x) * x); return f32(Sum.last);', LOST],
    ['one arm of a conditional', 'const d = x > 9. ? x : f32(f64(x)); return d * x;', LOST],
    ['a conditional of doubles', 'const a: f64 = x > 9. ? f64(2.) : f64(x); return f32(a);', LOST],
    ['a value that one branch leaves', `${HELD} if (x > 9.) { d = x; } return d * x;`, LOST],
    ['a value that a branch returns', `${HELD} if (x < 9.) { return d; } d = x; return d;`, LOST],
    [
      'a value that one case leaves',
      `${HELD} switch (i32(x)) { case 1: d = x; break; case 2: break; default: d = x; } return d;`,
      LOST,
    ],
    [
      'a value that no case may take',
      `${HELD} switch (i32(x)) { case 1: d = x; break; } return d;`,
      LOST,
    ],
    [
      'a turn that continues',
      `${TURNS} { y += d; d = f32(f64(x)); if (i < 2) { continue; } d = 0.; } return y;`,
      LOST,
    ],
    [
      'a turn that breaks',
      `${TURNS} { d = f32(f64(x)); if (i > 1) { break; } d = 0.; } return d;`,
      LOST,
    ],
    ['a lane that a product mixes', `${PAIR} return dot(v, vec2(0., x));`, LOST],
    ['a swizzle that takes the lane', `${PAIR} const w = v.yx; return w.y * x;`, LOST],
    [
      'an element at a varying index',
      'const xs: array<f32, 2> = [f32(f64(x)), 2.]; let k = 0; for (let i = 0; i < 2; i++) { k = i; } return xs[k] * x;',
      LOST,
    ],
    [
      'a module variable that a call may overwrite',
      'kept = f64(x); const u = x > 9. ? forgotten() : 1.; return f32(kept) * u;',
      LOST,
    ],
  ])('%s: %s', (_what, body, message) => {
    expect(refusal(`${HELPERS}export function f(x: f32): f32 { ${body} }`, { mode })).toBe(message);
  });

  it.each([
    ['a double that no parameter reaches', 'const k: f64 = 0.1; return x * f32(k * 2.);', 3, 0.2],
    ['a comparison', 'return f64(x) * 2. > 1. ? x * x : x;', 3, 6],
    [
      'a comparison of a variable',
      'const d = f64(x) * 2.; if (d > 1.) { return x * x; } return x;',
      3,
      6,
    ],
    ['a comparison in a helper', 'return chosen(f64(x), x);', 3, 6],
    ['a step function', 'return x * f32(floor(f64(x)));', 3.5, 3],
    ['an integer', 'return x * f32(i32(f64(x)));', 3.5, 3],
    ['a converted value that only a comparison reads', `${TWICE} return d > 1. ? x * x : x;`, 3, 6],
    ['a converted value that only an integer reads', `${TWICE} return x * f32(i32(d));`, 3.2, 6],
    ['a converted value that only a step function reads', `${TWICE} return x * floor(d);`, 3.2, 6],
    ['a converted value that nothing reads', `${TWICE} return x * x;`, 3, 6],
    ['an argument that the helper leaves out', 'return x * f32(second(f64(x), f64(2.)));', 3, 2],
    ['a method whose field the result does not read', `${NEW_SUM} p.note(f64(x)); return x;`, 3, 1],
    ['a value written over', `${HELD} d = x; return d * x;`, 3, 6],
    ['a double written over', 'let a = f64(x); a = 4.; return f32(a) * x;', 3, 4],
    [
      'a value that both branches write over',
      `${HELD} if (x > 1.) { d = x; } else { d = 1.; } return d * x;`,
      3,
      6,
    ],
    [
      'a value that every case writes over',
      `${HELD} switch (i32(x)) { case 1: d = 1.; break; default: d = x; } return d * x;`,
      3,
      6,
    ],
    [
      'a value that every turn writes over',
      `${TURNS} { d = f32(f64(x)); d = x; if (i > 1) { break; } y += d; } return y * x;`,
      3,
      12,
    ],
    ['another lane', `${PAIR} v.y = x; return v.y * x;`, 3, 6],
    ['another lane of a sum', `${PAIR} const w = sin(v) + v; return w.y;`, 3, 0],
    ['another lane of a swizzle', `${PAIR} const w = v.yx; return w.x * x;`, 3, 1],
    ['another column', 'const m = mat2(vec2(f32(f64(x))), vec2(5.)); return m[1].x * x;', 3, 5],
    ['another element', 'const xs: array<f32, 2> = [f32(f64(x)), 2.]; return xs[1] * x;', 3, 2],
    ['another field', `${NEW_SUM} p.add(f64(x)); p.b = 3.; return p.b * x;`, 3, 3],
    ['a field that a method resets', `${NEW_SUM} p.note(f64(x)); p.clear(); return p.b * x;`, 3, 2],
    [
      'a double that a method resets',
      `${NEW_SUM} p.add(f64(x)); p.clear(); return f32(p.a) * x;`,
      3,
      4,
    ],
  ])('differentiates beside %s: %s', (_what, body, at, want) => {
    const source = `${HELPERS}export function f(x: f32): f32 { ${body} }`;
    expect(derivative(source, at, { mode })).toBeCloseTo(want, 12);
  });
});

it('grad (forward) differentiates beside a module variable that the result does not read', () => {
  const source = `${HELPERS}export function f(x: f32): f32 { store(f64(x)); return x * x; }`;
  expect(derivative(source, 3, { mode: 'forward' })).toBe(6);
});

it('grad (forward) differentiates beside a module variable that is written over', () => {
  const source = `${HELPERS}export function f(x: f32): f32 { store(f64(x)); const u = forgotten(); return f32(kept) * u * x; }`;
  expect(derivative(source, 3, { mode: 'forward' })).toBe(2);
});

it('grad (forward) refuses only a lane along which it differentiates', () => {
  const { module } = compile(`"use typeshade";
export function f(v: vec2): f32 { return v.x * f32(f64(v.y) * 2.); }`);
  const along = (direction: readonly number[]) => {
    const made = grad(module!, 'f', 'v', { direction });
    return compileModule(made.module).fns[made.name]!([3, 5]);
  };
  expect(along([1, 0])).toBe(10);
  expect(() => along([1, 1])).toThrow(LOST);
});

it('grad ends on a function that calls itself', () => {
  const module = moduleOf(`function g(a: f64): f32 { return f32(a); }
export function f(x: f32): f32 { return g(f64(x)); }`);
  const [g, f] = module.funcs as [FuncDecl, FuncDecl];
  const a: Expr = { op: 'param', type: { kind: 'f64' }, name: 'a' };
  const small: Expr = {
    op: 'compare',
    type: boolT,
    cop: '<',
    a,
    b: { op: 'lit', type: { kind: 'f64' }, value: 1 },
  };
  const again: Stmt = { s: 'return', expr: { op: 'call', type: f32T, fn: 'g', args: [a] } };
  const body: Stmt[] = [{ s: 'if', arms: [{ cond: small, body: g.body }] }, again];
  const recursive = { ...module, funcs: [{ ...g, body }, f] };
  expect(() => grad(recursive, 'f', 'x')).toThrow(lost('g', 'f64', 'f32'));
});

it('grad ends on a recursion in which one function has more than 32 states', () => {
  const FIVE = [1, 2, 3, 4, 5];
  const module = moduleOf(`let m: f64 = 0.;
let a: f64 = 0.;
${FIVE.map((i) => `let b${i}: f64 = 0.;`).join('\n')}
function leaf(): f32 { return 0.; }
${FIVE.map(
  (i) => `function p${i}(d: f64): f32 {
  b${i} = d;
  const u = ${i === 1 ? 'leaf()' : `p${i - 1}(d)`};
  b${i} = 0.;
  return u + ${i === 1 ? 'leaf()' : `p${i - 1}(d)`};
}`,
).join('\n')}
function again(n: i32): f32 { return 0.; }
function h(n: i32): f32 {
  let u = 0.;
  if (n > 0) {
    u = again(n - 1);
    a = m;
    m = 0.;
    u += leaf();
  }
  return u;
}
export function f(x: f32): f32 {
  a = f64(x);
  let u = p5(a);
  m = a;
  u += leaf();
  m = 0.;
  a = 0.;
  u += h(2);
  return x;
}`);
  const recursive = JSON.stringify(module).replaceAll('"fn":"again"', '"fn":"h"');
  const { module: made, name } = grad(JSON.parse(recursive) as ModuleDecl, 'f', 'x');
  expect(compileModule(made).fns[name]!(3)).toBe(1);
});

describe('grad on a module that only the builder makes', () => {
  const HELD = `let kept: f64 = 0.;
function mk(): vec2 { return vec2(f32(kept), 1.); }
function clear(): i32 { kept = 0.; return 0; }
function put(v: f64): i32 { kept = v; return 0; }`;

  function inPlace(source: string, local: string): ModuleDecl {
    const module = moduleOf(source);
    const f = module.funcs.find((g) => g.name === 'f')!;
    const held = f.body.find((s) => s.s === 'let' && s.name === local) as Extract<
      Stmt,
      { s: 'let' }
    >;
    const body = f.body
      .filter((s) => s !== held)
      .map((s) => mapStmt(s, (e) => (e.op === 'varref' && e.name === local ? held.expr : e)));
    return { ...module, funcs: module.funcs.map((g) => (g === f ? { ...f, body } : g)) };
  }

  it.each([
    [
      'an argument by reference that a later argument writes',
      `export function f(x: f32): f32 {
  let d = x;
  const put = (): f32 => { d = f32(f64(x)); return 1.; };
  const h = (k: f32): f32 => { d *= k; return d; };
  const i = put();
  return h(i);
}`,
      'f_put',
    ],
    [
      'an argument by reference that a later argument clears',
      `export function f(x: f32): f32 {
  let d: f64 = f64(x);
  const clear = (): f32 => { d = 0.; return 1.; };
  const h = (k: f32): f32 => { const u = f32(d); d = 0.; return u * k; };
  const i = clear();
  return h(i);
}`,
      'f_h',
    ],
    [
      'a call that a written place holds, once',
      `export function f(x: f32): f32 {
  let a: f64 = f64(x);
  let b: f64 = 2.;
  const xs: array<f32, 2> = [1., 2.];
  const swap = (): i32 => { const t = a; a = b; b = t; return 0; };
  const i = swap();
  xs[i] += 1.;
  return f32(b);
}`,
      'f',
    ],
    [
      'a value whose index clears what the value read',
      `${HELD}
export function f(x: f32): f32 { put(f64(x)); const i = clear(); return mk()[i] + x; }`,
      'mk',
    ],
    [
      'a value beside a place that clears what the value reads',
      `${HELD}
export function f(x: f32): f32 {
  const xs: array<f32, 2> = [1., 2.];
  put(f64(x));
  const i = clear();
  xs[i] = f32(kept);
  return xs[0] + x;
}`,
      'f',
    ],
  ])('refuses the double that it loses: %s', (_label, source, where) => {
    expect(() => grad(inPlace(source, 'i'), 'f', 'x')).toThrow(lost(where, 'f64', 'f32'));
  });

  const renamed = (module: ModuleDecl, from: string, to: string): ModuleDecl => ({
    ...module,
    funcs: JSON.parse(
      JSON.stringify(module.funcs).replaceAll(`"name":"${from}"`, `"name":"${to}"`),
    ) as FuncDecl[],
  });

  it.each([
    [
      'reads the variable before its local',
      `function g(): f32 {
  const y = f32(kept);
  if (y > 1000.) { let inner: f64 = 1.; inner += 1.; }
  return y;
}
export function f(x: f32): f32 { kept = f64(x); return g() + x; }`,
      'g',
    ],
    [
      'reads the variable after its local',
      `function g(): f32 {
  if (kept > 1000.) { let inner: f64 = 1.; inner += 1.; }
  return f32(kept);
}
export function f(x: f32): f32 { kept = f64(x); return g() + x; }`,
      'g',
    ],
    [
      'writes the variable before its local',
      `function g(d: f64): void {
  kept = d;
  if (d > 1000.) { let inner: f64 = 1.; inner += 1.; }
}
export function f(x: f32): f32 { g(f64(x)); return f32(kept) + x; }`,
      'f',
    ],
  ])(
    'follows a module variable in a function with a local of its name: %s',
    (_label, source, where) => {
      const module = renamed(moduleOf(`let kept: f64 = 0.;\n${source}`), 'inner', 'kept');
      expect(() => grad(module, 'f', 'x')).toThrow(lost(where, 'f64', 'f32'));
    },
  );

  it('keeps what a function writes by name into the object that it takes by reference', () => {
    const module = moduleOf(`class P { a: f64 = 0.; b: f32 = 0.; }
let m: P;
let other: P;
function h(p: P, d: f64): f32 { m.a = d; return 1.; }
export function f(x: f32): f32 { const t = h(other, f64(x)); return f32(m.a) * t + x; }`);
    const funcs = renamed(module, 'other', 'm').funcs.map((g) => ({
      ...g,
      params: g.params.map((p) => (p.name === 'p' ? { ...p, mode: 'inout' as const } : p)),
    }));
    expect(() => grad({ ...module, funcs }, 'f', 'x')).toThrow(lost('f', 'f64', 'f32'));
  });
});

describe.each(MODES)('grad (%s): a function that is called in more than 32 states', (mode) => {
  const STATES = [1, 2, 3, 4, 5, 6, 7];
  const source = (last: string): string => `${STATES.map((i) => `let m${i}: f64 = 0.;`).join('\n')}
function g0(d: f64): f32 { return ${last}; }
${STATES.map(
  (i) => `function g${i}(d: f64): f32 {
  m${i} = d;
  const a = g${i - 1}(d);
  m${i} = 0.;
  return a + g${i - 1}(d);
}`,
).join('\n')}
export function f(x: f32): f32 { return g7(f64(x)) * x; }`;

  it('carries a derivative that no double holds', () => {
    expect(derivative(source('m1 > 1. ? 1. : 2.'), 0.5, { mode })).toBe(256);
  });

  it('refuses one that a double holds in one of the states', () => {
    expect(refusal(source('f32(m7)'), { mode })).toBe(lost('g0', 'f64', 'f32'));
  });
});

describe('grad (reverse): an adjoint of the author', () => {
  const source = (body: string): string => `interface Adjoint { a: f32; }
function g(a: f32): f32 { return f32(f64(a) * a); }
function back(a: f32, dy: f32): Adjoint { return { a: 2. * a * dy }; }
export function f(x: f32): f32 { ${body} }`;
  const options: GradOptions = { mode: 'reverse', custom: { g: 'back' } };

  it('stands for a function that computes in doubles', () => {
    expect(derivative(source('return g(x);'), 3, options)).toBe(6);
  });

  it('does not carry a derivative that a double lost before it', () => {
    expect(refusal(source('return g(f32(f64(x) * 2.));'), options)).toBe(LOST);
  });

  it('does not carry one through a double that its function takes', () => {
    const wide = `interface Adjoint { a: f64; }
function g(a: f64): f32 { return f32(a * a); }
function back(a: f64, dy: f32): Adjoint { return { a: 2. * a * dy }; }
export function f(x: f32): f32 { return g(f64(x)); }`;
    expect(refusal(wide, options)).toBe(lost('g', 'f64', 'f32'));
  });

  const beside = (takes: string, value: string, body: string, slope = value): string => `
interface Adjoint { k: f32; }
interface Pair { a: f64; b: f64; }
class Held { a: f64 = 0.; }
let kept: f64 = 2.;
let narrow: f32 = 0.;
function keep(d: f64): void { kept = d; narrow = f32(d); }
function g(${takes}k: f32): f32 { return ${value} * k; }
function back(${takes}k: f32, dy: f32): Adjoint { return { k: ${slope} * dy }; }
export function f(x: f32): f32 { ${body} }`;

  it.each([
    [
      'a struct',
      beside('p: Pair, ', 'f32(p.a)', 'const p: Pair = { a: f64(x), b: 1. }; return g(p, x);'),
    ],
    [
      'an array',
      beside(
        'p: array<f64, 2>, ',
        'f32(p[0])',
        'const p: array<f64, 2> = [f64(x), 1.]; return g(p, x);',
      ),
    ],
    ['a vector', beside('p: vec2f64, ', 'f32(p.x)', 'return g(vec2f64(f64(x), 1.), x);')],
    ['a module variable', beside('', 'f32(kept)', 'keep(f64(x)); return g(x);')],
    [
      'a loop',
      beside(
        'd: f64, ',
        'f32(d)',
        'let d: f64 = 1.; let s = 0.; for (let i = 0; i < 2; i++) { s += g(d, x); d *= f64(x); } return s;',
      ),
    ],
  ])('refuses a derivative that its function reads from a double: %s', (_label, wide) => {
    expect(refusal(wide, options)).toBe(lost('g', 'f64', 'f32'));
  });

  it('refuses one that a module variable lost before', () => {
    const source = beside('', 'narrow', 'keep(f64(x)); return g(x);');
    expect(refusal(source, options)).toBe(lost('keep', 'f64', 'f32'));
  });

  it.each([
    [
      'a module variable',
      'g',
      `function g(p: Held, k: f32): f32 { narrow = f32(f64(k)); return k; }`,
      'return y + narrow;',
    ],
    [
      'an object',
      'f',
      `function g(p: Held, k: f32): f32 { p.a = f64(k); return k; }`,
      'return y + f32(p.a);',
    ],
  ])('refuses one that its function writes beside the result: %s', (_label, where, g, last) => {
    const source = `interface Adjoint { k: f32; }
class Held { a: f64 = 0.; }
let narrow: f32 = 0.;
${g}
function back(p: Held, k: f32, dy: f32): Adjoint { return { k: dy }; }
export function f(x: f32): f32 { const p = new Held(); const y = g(p, x); ${last} }`;
    expect(refusal(source, options)).toBe(lost(where, 'f64', 'f32'));
  });

  it.each([
    [
      'another field',
      beside('p: Pair, ', 'f32(p.b)', 'const p: Pair = { a: f64(x), b: 0.5 }; return g(p, x);'),
      0.5,
    ],
    ['a comparison', beside('d: f64, ', '(d > 1. ? 2. : 3.)', 'return g(f64(x), x);'), 2],
    ['no double', beside('d: f64, ', '4.', 'return g(f64(x), x);'), 4],
    ['a module variable before its write', beside('', 'f32(kept)', 'return g(x);'), 2],
  ])('takes a function whose result reads %s', (_label, source, slope) => {
    expect(derivative(source, 3, options)).toBe(slope);
  });

  it('takes a lane of the result that no double reaches', () => {
    const source = `interface Adjoint { k: f32; }
function g(d: f64, k: f32): vec2 { return vec2(f32(d), k * 3.); }
function back(d: f64, k: f32, dy: vec2): Adjoint { return { k: dy.y * 3. }; }
export function f(x: f32): f32 { return g(f64(x), x).LANE; }`;
    expect(derivative(source.replace('LANE', 'y'), 3, options)).toBe(3);
    expect(refusal(source.replace('LANE', 'x'), options)).toBe(lost('g', 'f64', 'f32'));
  });

  it('takes a number that lost its derivative and that its function does not read', () => {
    const source = `interface Adjoint { j: f32; k: f32; }
function g(j: f32, k: f32): f32 { return k * 3.; }
function back(j: f32, k: f32, dy: f32): Adjoint { return { j: 0., k: dy * 3. }; }
export function f(x: f32): f32 { return g(f32(f64(x)), x); }`;
    expect(derivative(source, 3, options)).toBe(3);
  });
});

describe('grad beside a function that the file declares as f64 (change 0206)', () => {
  const widened = (name: string): string =>
    `function ${name}(n: f64): f64 { return 1.; }
export function f(x: f32): f32 { const d: f64 = 0.5; return Math.fround(d * x) * x; }`;

  it.each(MODES)('reads the widening that the compiler writes as a conversion, %s', (mode) => {
    expect(refusal(widened('f64'), { mode })).toBe(lost('f', 'f64', 'f32'));
    expect(refusal(widened('q'), { mode })).toBe(lost('f', 'f64', 'f32'));
  });
});
