import { describe, expect, it } from 'bun:test';
import { glslEs300Backend } from '../backends/glsl.js';
import { emitModuleAt, wgslBackend } from '../backends/wgsl.js';
import { lowerForBackend } from '../emit.js';
import { boolT, f32T, i32T, type Expr, type FuncDecl, type ModuleDecl } from '../ir/index.js';
import { compileModule } from '../oracle.js';
import { bothTake } from '../../testing/both-halves.js';
import { MAX_NESTED } from './hoist-in-place.js';
import { takesAsTypeScript, typescriptValue } from '../../testing/typescript-value.js';

const LEVELS = ['O0', 'O1', 'O2'] as const;

function everyLoweringGives(
  module: ModuleDecl,
  fn: string,
  args: readonly number[],
  want: number,
): void {
  for (const backend of [wgslBackend, glslEs300Backend])
    for (const level of LEVELS) {
      const { fns } = compileModule(lowerForBackend(module, backend, level), { precision: 'f32' });
      const got = (fns[fn] as (...xs: readonly number[]) => number)(...args);
      expect([backend.id, level, ...args, got]).toEqual([backend.id, level, ...args, want]);
    }
}

const HELPERS = `"use typeshade";
class P { a: f32 = 1.; b: f32 = 2.; }
function bump(p: P): bool { p.a = p.a + 1.; return p.a > 3.; }
function next(p: P): f32 { p.a = p.a + 1.; return p.a; }
function hv(y: f32): f32 { let s = y; for (let i: i32 = 0; i < 9; i++) { s = s + y * f32(i); if (s > 50.) { s = 50.; } } return s; }
function twice(x: f32): f32 { return x * 2.; }
function more(x: f32): f32 { return x + 3.; }
`;

function agrees(source: string, inputs: readonly number[]): string {
  const program = HELPERS + source;
  let wgsl = '';
  for (const x of inputs) {
    const want = typescriptValue(program, 't', [x]);
    const { result } = takesAsTypeScript(program, 't', [x], want);
    everyLoweringGives(result.module!, 't', [x], want);
    wgsl = result.wgsl!;
  }
  return wgsl;
}

describe('a costly conditional in a loop header', () => {
  it('is tested again on every iteration', () => {
    agrees(
      `export function t(x: f32): f32 {
        let n = x; let s = 0.;
        for (let i: i32 = 0; f32(i) < (n > 1. ? hv(n) : 2.); i++) { n = 0.; s += 1.; }
        return s; }`,
      [0, 2],
    );
  });

  it('is tested after a continue, which still runs the update', () => {
    agrees(
      `export function t(x: f32): f32 {
        let n = x; let s = 0.;
        for (let i: i32 = 0; f32(i) < (n > 1. ? hv(n) : 6.); i++) {
          if (i === 1) { n = 0.; continue; }
          if (i === 7) { break; }
          s += f32(i) + 1.;
        }
        return s; }`,
      [0, 2],
    );
  });

  it('follows a call of the same condition that writes', () => {
    agrees(
      `export function t(x: f32): f32 {
        const q = new P(); q.a = x; let n = x; let s = 0.;
        while (next(q) < (n > 1. ? hv(n) : 9.)) { s += q.a; n = 0.; }
        return s + q.a * 100.; }`,
      [0, 2],
    );
  });

  it('keeps the test before it in the header', () => {
    const wgsl = agrees(
      `export function t(x: f32): f32 {
        let n = x; let s = 0.;
        for (let i: i32 = 0; i < 9 && s < (n > 1. ? hv(n) : 2.); i++) { n = n - 1.; s += 1.; }
        return s; }`,
      [0, 2, 30],
    );
    expect(wgsl).toContain('(i < 9); i = (i + 1)');
  });

  it('runs once, before the loop, when the loop changes nothing that it reads', () => {
    const wgsl = agrees(
      `export function t(x: f32): f32 {
        let s = 0.;
        for (let i: i32 = 0; f32(i) < (x > 1. ? hv(x) : 2.); i++) { s += 1.; }
        return s; }`,
      [0, 2],
    );
    expect(wgsl).toContain('(f32(i) < _sel0)');
  });
});

describe('a costly conditional or a match in the condition of an else if', () => {
  it('runs after the conditions before it', () => {
    agrees(
      `function bf(p: P): bool { return bump(p); }
      export function t(x: f32): f32 {
        const q = new P(); q.a = x + 1.;
        if (bf(q)) { return q.a; }
        else if ((q.a === 2. ? hv(1.) : q.a === 3. ? hv(0.) : 7.) > 10.) { return 50.; }
        else if ((q.a === 3. ? hv(2.) : 1.) > 10.) { return 60.; }
        else { return 77. + q.a; } }`,
      [0, 1, 2, 5],
    );
  });

  it('runs after them when a function value makes it a match', () => {
    agrees(
      `export function t(x: f32): f32 {
        const h = x > 1. ? twice : more;
        const q = new P(); q.a = x + 1.;
        if (bump(q)) { return q.a; }
        else if (h(q.a) > 5.5) { return 50.; }
        else { return 77. + q.a; } }`,
      [0, 1, 1.5, 5],
    );
  });
});

describe('a conditional inside an arm of another one', () => {
  it('stands inside the branch of the outer one', () => {
    const wgsl = agrees(
      'export function t(x: f32): f32 { return x > 0. ? (x > 1. ? hv(x) : 2.) : 3.; }',
      [-1, 0.5, 2],
    );
    expect(wgsl).toMatch(/if \(\(x > 0\.0\)\) \{\n\s+if \(\(x > 1\.0\)\) \{/);
  });

  it('gives an else if and one slot for a chain', () => {
    const wgsl = agrees(
      'export function t(x: f32): f32 { return x > 3. ? hv(x) : x > 2. ? hv(1.) : x > 1. ? hv(0.) : 3.; }',
      [0, 1.5, 2.5, 4],
    );
    expect(wgsl.match(/\} else if \(/g)).toHaveLength(2);
    expect(wgsl).not.toContain('_sel1');
  });

  it('stands behind the left side of && and ||', () => {
    const wgsl = agrees(
      `export function t(x: f32): f32 {
        if (x > 0. && (x > 1. ? hv(x) : 2.) > 3.) { return 1.; }
        return x < -5. || (x < -1. ? hv(-x) : 2.) > 3. ? 2. : 3.; }`,
      [-9, -2, 0, 0.5, 2],
    );
    expect(wgsl).toMatch(/if \(\(x > 0\.0\)\) \{\n\s+var _sel\d+: f32;/);
  });
});

describe('an operand on the left of a match', () => {
  const PASSED = `function add(p: P, k: f32): f32 { p.a = p.a + k + 1.; return p.a; }
    function peek(p: P, k: f32): f32 { return p.b + k; }
    function sum(p: P, k: f32): f32 { return p.a * 10. + k; }
    `;

  it('is passed as the object that the match writes, not as a copy', () => {
    agrees(
      `${PASSED}export function t(x: f32): f32 {
        const q = new P(); const h = x > 0. ? add : peek; return sum(q, h(q, x)); }`,
      [0, 1, 3],
    );
  });

  it('is passed as the element of an array that the match writes', () => {
    agrees(
      `${PASSED}export function t(x: f32): f32 {
        const ps: array<P, 2> = [new P(), new P()]; const h = x > 0. ? add : peek;
        return sum(ps[1], h(ps[1], x)) + ps[1].a * 100.; }`,
      [0, 1, 3],
    );
  });
});

describe('the limits of a target', () => {
  it('keeps a derivative out of the switch of a match that is not uniform', () => {
    const { wgsl } = bothTake(`"use typeshade";
class U { k: f32; }
declare const u: uniform<U>;
function A(x: f32): f32 { return x * 2.; }
function C(x: f32): f32 { return x + 3.; }
function E(x: f32, z: i32): f32 { return dpdx(x) * f32(z); }
function F(x: f32, z: i32): f32 { return x; }
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  const h = uv.x > 0.5 ? A : C; const d = u.k > 0.5 ? E : F;
  let n = uv.x; if (u.k > 3.) { n = 2.; }
  n = h(d(n, 1)); return vec4(n);
}
`).result;
    expect(wgsl).toMatch(/\n  switch d\b[^]* = E\([^]*\n  \}\n[^]*\n  switch h\b/);
  });

  const deepest = (text: string): number => {
    let depth = 0;
    let most = 0;
    for (const c of text) {
      if (c === '{') most = Math.max(most, ++depth);
      if (c === '}') depth--;
    }
    return most;
  };
  const LINKS = Array.from({ length: 130 }, (_, i) => i);

  it('nests a long chain of ?: no deeper than MAX_NESTED links', () => {
    const chain = LINKS.map((i) => `x > ${130 - i}. ? hv(x + ${i}.) : `).join('');
    const wgsl = agrees(`export function t(x: f32): f32 { return ${chain}2.; }`, [0, 7.5, 129.5]);
    expect(wgsl.match(/\} else if \(/g)!.length).toBeGreaterThan(MAX_NESTED - 2);
    expect(wgsl).not.toMatch(new RegExp(`(\\} else if [^]{1,80}){${MAX_NESTED + 2}}`));
  });

  it('nests a long chain of else if no deeper than MAX_NESTED links', () => {
    const chain = LINKS.slice(0, 100).map(
      (i) => `if ((x > ${i}.5 ? hv(x + ${i}.) : ${i}.) > 45.) { return ${i}.; }`,
    );
    const wgsl = agrees(
      `export function t(x: f32): f32 { ${chain.join(' else ')} return -1.; }`,
      [0, 7],
    );
    expect(deepest(wgsl)).toBeLessThan(2 * MAX_NESTED);
  });
});

const lit = (value: number): Expr => ({ op: 'lit', type: f32T, value });
const int = (value: number): Expr => ({ op: 'lit', type: i32T, value });
const ref = (name: string): Expr => ({ op: 'varref', type: f32T, name });
const arg = (name: string): Expr => ({ op: 'param', type: f32T, name });
const add = (a: Expr, b: Expr): Expr => ({ op: 'binop', type: f32T, bop: '+', a, b });
const compared = (cop: '==' | '>', a: Expr, b: Expr): Expr => ({
  op: 'compare',
  type: boolT,
  cop,
  a,
  b,
});
const io: FuncDecl = {
  name: 'io',
  params: [{ name: 'm', type: f32T, mode: 'inout' }],
  ret: f32T,
  body: [
    { s: 'assignOp', bop: '+', target: arg('m'), expr: lit(1) },
    { s: 'return', expr: lit(1) },
  ],
};
const bumpG: FuncDecl = {
  name: 'bumpG',
  params: [],
  ret: f32T,
  body: [
    { s: 'assignOp', bop: '+', target: ref('g'), expr: lit(1) },
    { s: 'return', expr: lit(1) },
  ],
};
const called = (f: FuncDecl, ...args: Expr[]): Expr => ({
  op: 'call',
  type: f32T,
  fn: f.name,
  args,
  declRef: f,
});
const picked = (cases: [number, Expr][], otherwise: Expr): Expr => ({
  op: 'matchExpr',
  type: f32T,
  scrutinee: { op: 'call', type: i32T, fn: 'i32', args: [arg('x')] },
  cases,
  default: otherwise,
});
const chosen = (cond: Expr, ifTrue: Expr, ifFalse: Expr): Expr => ({
  op: 'select',
  type: f32T,
  cond,
  ifTrue,
  ifFalse,
});

function runs(body: FuncDecl['body'], x: number, want: number): ModuleDecl {
  const t: FuncDecl = { name: 't', params: [{ name: 'x', type: f32T }], ret: f32T, body };
  const module: ModuleDecl = {
    consts: [],
    structs: [],
    bindings: [],
    vars: [{ name: 'g', type: f32T, space: 'private' }],
    funcs: [io, bumpG, t],
  };
  expect((compileModule(module).fns['t'] as (x: number) => number)(x)).toBe(want);
  everyLoweringGives(module, 't', [x], want);
  return module;
}

const v = (value: number): FuncDecl['body'][number] => ({
  s: 'var',
  name: 'v',
  type: f32T,
  init: lit(value),
});
const vThen = (q: Expr): FuncDecl['body'] => [
  v(10),
  { s: 'let', name: 'q', expr: q },
  { s: 'return', expr: add(ref('v'), { ...add(ref('q'), lit(100)), bop: '*' } as Expr) },
];

describe('a module of the IR builder', () => {
  const xIs = (n: number): Expr => compared('==', arg('x'), lit(n));

  it('runs a writing arm only when every conditional around it takes it', () => {
    const inner = chosen(xIs(1), called(io, ref('v')), arg('x'));
    runs(vThen(chosen(compared('>', arg('x'), lit(0)), inner, inner)), 1, 111);
    const nested = picked([[5, picked([[1, called(io, ref('v'))]], lit(3))]], lit(4));
    runs(vThen(nested), 1, 410);
    const inArm = chosen(
      compared('>', arg('x'), lit(3)),
      picked([[1, called(io, ref('v'))]], lit(3)),
      lit(4),
    );
    runs(vThen(inArm), 1, 410);
    runs(vThen(chosen(xIs(1), called(io, ref('v')), picked([], lit(3)))), 5, 310);
    runs(vThen(picked([[1, called(io, ref('v'))]], lit(3))), 1, 111);
    runs(vThen(picked([[1, called(io, ref('v'))]], lit(3))), 5, 310);
  });

  it('reads an operand before the match on its right writes it', () => {
    runs(
      [v(1), { s: 'return', expr: add(ref('v'), picked([[1, called(io, ref('v'))]], lit(1))) }],
      1,
      2,
    );
    runs([{ s: 'return', expr: add(ref('g'), picked([], called(bumpG))) }], 1, 1);
  });

  it('runs an operand that writes before the match on its right reads', () => {
    const cond = compared('==', called(io, ref('v')), picked([[1, ref('v')]], lit(1)));
    runs(
      [
        v(1),
        { s: 'if', arms: [{ cond, body: [{ s: 'return', expr: lit(2) }] }] },
        { s: 'return', expr: lit(1) },
      ],
      1,
      1,
    );
  });

  it('writes in the condition of a select before its arms are read', () => {
    const cond = compared('==', lit(1), called(io, ref('v')));
    const module = runs([v(1), { s: 'return', expr: chosen(cond, ref('v'), lit(1)) }], 1, 2);
    for (const level of LEVELS) {
      const wgsl = emitModuleAt(module, level);
      expect(wgsl).not.toMatch(/select\(.*io\(/);
      expect(wgsl.lastIndexOf('io(&v)')).toBeLessThan(wgsl.lastIndexOf(' v'));
    }
  });

  it('reads the target of a compound assignment before the match writes it', () => {
    const f32Array = { kind: 'array', elem: f32T, size: 3 } as const;
    const target: Expr = {
      op: 'index',
      type: f32T,
      base: { op: 'varref', type: f32Array, name: 'xs' },
      idx: { op: 'call', type: i32T, fn: 'i32', args: [called(io, ref('v'))] },
    };
    runs(
      [
        v(1),
        {
          s: 'var',
          name: 'xs',
          type: f32Array,
          init: { op: 'construct', type: f32Array, args: [lit(1), lit(20), lit(300)] },
        },
        { s: 'assignOp', bop: '+', target, expr: picked([[1, ref('v')]], lit(7)) },
        {
          s: 'assignOp',
          bop: '+',
          target: ref('v'),
          expr: picked([[1, called(io, ref('v'))]], lit(1)),
        },
        { s: 'return', expr: add(ref('v'), { ...target, idx: int(1) }) },
      ],
      1,
      25,
    );
  });
});
