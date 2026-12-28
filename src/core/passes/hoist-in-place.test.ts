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
        for (let i: i32 = 0; i < 11 && s < (n > 1. ? hv(n) : 2.); i++) { n = n - 1.; s += 1.; }
        return s; }`,
      [0, 2, 30],
    );
    expect(wgsl).toContain('(i < 11); i = (i + 1)');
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

describe('a conditional that no target has an operator for, in the init or the update of a for', () => {
  const HEADERS = `interface T3 { a: f32; b: f32; }
class Q { k: f32 = 0.; get opt(): f32 | undefined { this.k += 1.; return this.k > 3. ? undefined : this.k; } }
function id(a: f32 | undefined): f32 { return a ?? 4.; }
export function t(x: f32): f32 {
  const s: T3 = { a: 1., b: 1. }; const u: T3 = { a: 1., b: 2. };
  const xs: array<f32, 2> = [0., 1.]; const ys: array<f32, 2> = [1., 0.];
  const p = new P(); const q = new Q(); let r: f32 = 0.;
  `;
  const gives = (loop: string): string => {
    const wgsl = agrees(`${HEADERS}${loop} return r + p.a * 100. + q.k * 1000.; }`, [0, 2, 5]);
    expect(wgsl).not.toMatch(/for \([^\n]*select\(/);
    return wgsl;
  };
  const SKIPS = 'if (i === 2) { r += 0.5; continue; } if (r > 5.) { break; } r += 1.;';

  it('runs in the body for a struct in the update, also at a continue', () => {
    gives(`for (let i: u32 = 0; i < 6; i += u32((i < 2 ? s : u).b) + 1) { ${SKIPS} }`);
    gives(`for (let i: u32 = 0; i < 6; i += u32((next(p) > 3. ? s : u).b)) { ${SKIPS} }`);
  });

  it('runs in the body for an array and for an optional value in the update', () => {
    gives(`for (let i = 0; i < 6; i += i32((r > 1. ? xs : ys)[1]) + 1) { ${SKIPS} }`);
    gives(`for (let i = 0; i < 9; i += i32(id(x > f32(i) ? 3. : undefined))) { ${SKIPS} }`);
    gives(`for (let i = 0; i < 9; i += i32(id(x > 0. ? 3. : undefined))) { ${SKIPS} }`);
    gives(`for (let i = 0; i < 9; i += i32(id(q?.opt)) + 1) { ${SKIPS} }`);
  });

  it('runs once ahead of the loop for the init, which stays a counted for', () => {
    const wgsl = gives(
      `for (let i: u32 = u32((next(p) > 0. ? s : u).b); i < 6; i++) { r += p.a; }`,
    );
    expect(wgsl).toContain('(i < 6u); i = (i + 1u)');
  });

  it('runs in two loops of one function, and in a loop inside a loop', () => {
    const step = 'i += i32((i < 2 ? s : u).b)';
    gives(
      `for (let i = 0; i < 6; ${step}) { ${SKIPS} } for (let i = 1; i < 6; ${step}) { r += 1.; }`,
    );
    gives(
      `for (let k = 0; k < 3; k += i32((k < 1 ? s : u).a)) {
        for (let i = k; i < 6; ${step}) { ${SKIPS} }
        if (k === 1) { continue; }
        r += 10.; }`,
    );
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

describe('a call of a function value in the argument of another one', () => {
  it('runs once, in the case that is taken', () => {
    agrees(
      `function count(p: P, x: f32): f32 { p.b = p.b + 1.; return x; }
      function keep(p: P, x: f32): f32 { return x + 2.; }
      export function t(x: f32): f32 {
        const q = new P();
        const inner = x < 5. ? count : keep;
        const outer = x > 1. ? twice : more;
        return outer(inner(q, x)) + q.b * 100.; }`,
      [0, 2, 7],
    );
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
  const derived = (leave: string): string =>
    bothTake(`"use typeshade";
class U { k: f32; }
declare const u: uniform<U>;
function A(x: f32): f32 { return x * 2.; }
function C(x: f32): f32 { return x + 3.; }
function E(x: f32, z: i32): f32 { const s = dpdx(x); ${leave}return s * f32(z); }
function F(x: f32, z: i32): f32 { return x; }
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  const h = uv.x > 0.5 ? A : C; const d = u.k > 0.5 ? E : F;
  let n = uv.x; if (u.k > 3.) { n = 2.; }
  n = h(d(n, 1)); return vec4(n);
}
`).result.wgsl!;

  it('keeps a derivative out of the switch of a match that is not uniform', () => {
    expect(derived('')).toMatch(/\n  switch d\b[^]* = E\([^]*\n  \}\n[^]*\n  switch h\b/);
  });

  it('lifts a derivative ahead of such a switch, and leaves the discard in the arm', () => {
    const wgsl = derived('if (x > 9.) { discard; } ');
    expect(wgsl.slice(wgsl.indexOf('  var _seq0'), wgsl.indexOf('  return vec4'))).toBe(`\
  var _seq0: f32;
  let _gv0 = dpdx(n);
  switch h.tag {
    case 0u: {
      var _seq1: f32;
      switch d.tag {
        case 0u: {
          _seq1 = E_grad(n, 1, _gv0);
        }
        default: {
          _seq1 = n;
        }
      }
      _seq0 = (_seq1 * 2.0);
    }
    default: {
      var _seq2: f32;
      switch d.tag {
        case 0u: {
          _seq2 = E_grad1(n, 1, _gv0);
        }
        default: {
          _seq2 = n;
        }
      }
      _seq0 = (_seq2 + 3.0);
    }
  }
  n = _seq0;
`);
    for (const name of ['E_grad', 'E_grad1'])
      expect(wgsl).toContain(`fn ${name}(x: f32, z: i32, hoist_d_h0: f32) -> f32 {
  if ((x > 9.0)) {
    discard;
  }
  return (hoist_d_h0 * f32(z));
}`);
  });

  it('keeps a discard inside the arm of the match that takes it', () => {
    const { wgsl } = bothTake(`"use typeshade";
function A(x: f32): f32 { return x * 2.; }
function B(x: f32): f32 { return x + 3.; }
function C(x: f32): f32 { if (x > 9.) { discard; } return x; }
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  const h = uv.x > 0.5 ? A : B; const d = uv.y > 0.5 ? C : B;
  return vec4(uv.x > 0.2 ? h(d(uv.x)) : 1.);
}
`).result;
    expect(wgsl).toMatch(/if \(\([^]*0\.2[^]*\{\n[^]*switch h[^]*C\([^]*\} else \{/);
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

function runs(
  body: FuncDecl['body'],
  x: number,
  want: number,
  helpers: FuncDecl[] = [],
): ModuleDecl {
  const t: FuncDecl = { name: 't', params: [{ name: 'x', type: f32T }], ret: f32T, body };
  const module: ModuleDecl = {
    consts: [],
    structs: [],
    bindings: [],
    vars: [{ name: 'g', type: f32T, space: 'private' }],
    funcs: [io, bumpG, ...helpers, t],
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

  const vec2T = { kind: 'vec', elem: 'f32', n: 2 } as const;
  const vec2bT = { kind: 'vec', elem: 'bool', n: 2 } as const;
  const both = (e: Expr): Expr => ({ op: 'construct', type: vec2T, args: [e] });
  const lanes = (cond: Expr, ifTrue: Expr, ifFalse: Expr): Expr => ({
    op: 'member',
    type: f32T,
    base: {
      op: 'select',
      type: vec2T,
      cond: { op: 'compare', type: vec2bT, cop: '>', a: both(cond), b: both(lit(5)) },
      ifTrue,
      ifFalse,
    },
    field: 'x',
  });

  it.each([
    ['the condition writes what an arm reads', called(bumpG), lit(3), ref('g'), 1],
    ['an arm writes what the condition reads', add(ref('g'), lit(5)), lit(3), called(bumpG), 1],
    ['both arms write', lit(9), add(called(bumpG), ref('g')), called(bumpG), 2],
  ] as const)('keeps the operator of a componentwise select where %s', (_, cond, yes, no, want) => {
    const module = runs([{ s: 'return', expr: lanes(cond, both(yes), both(no)) }], 1, want);
    for (const level of LEVELS) {
      expect(emitModuleAt(module, level)).toMatch(
        /let _sel0 = [^]*let _sel1 = [^]*let _sel2 = [^]*select\(_sel2, _sel1, _sel0\)/,
      );
    }
  });

  it('reads the arms of a select that holds a derivative after its condition', () => {
    const derivative: Expr = { op: 'call', type: f32T, fn: 'dpdx', args: [arg('x')] };
    const cond = compared('>', called(bumpG), lit(5));
    const t: FuncDecl = {
      name: 't',
      params: [{ name: 'x', type: f32T }],
      ret: f32T,
      body: [{ s: 'return', expr: chosen(cond, derivative, ref('g')) }],
    };
    const vars = [{ name: 'g', type: f32T, space: 'private' }] as const;
    const module = { consts: [], structs: [], bindings: [], vars, funcs: [bumpG, t] };
    expect(emitModuleAt(module, 'O0')).toMatch(
      /let _sel0 = \(bumpG\(\) > 5\.0\);\n[^]*select\(g, [^\n]*_sel0\)/,
    );
  });

  it('keeps the operator of a componentwise select that is the arm of an if', () => {
    const inner = lanes(called(bumpG), both(lit(3)), both(ref('g')));
    const select = (inner as Expr & { op: 'member' }).base;
    const outer: Expr = {
      op: 'select',
      type: vec2T,
      cond: compared('>', arg('x'), lit(0)),
      ifTrue: select,
      ifFalse: both(lit(7)),
    };
    const picks: Expr = { op: 'member', type: f32T, base: outer, field: 'x' };
    const module = runs([{ s: 'return', expr: picks }], 1, 1);
    expect(emitModuleAt(module, 'O0')).toMatch(/if \(\(x > 0\.0\)\) \{[^]*select\(_sel/);
  });

  it('leaves an arm that writes beside a derivative to the operator, which GLSL evaluates lazily', () => {
    const slope: Expr = { op: 'call', type: f32T, fn: 'dpdx', args: [arg('x')] };
    const q = chosen(compared('>', arg('x'), lit(5)), add(slope, called(bumpG)), ref('g'));
    runs(
      [
        { s: 'let', name: 'q', expr: q },
        { s: 'return', expr: add(ref('g'), ref('q')) },
      ],
      1,
      0,
    );
  });

  it('leaves the update of a loop with a raw statement, which may hold a continue', () => {
    const update: FuncDecl['body'][number] = {
      s: 'assign',
      target: ref('v'),
      expr: chosen(compared('>', called(io, ref('v')), lit(3)), ref('v'), lit(9)),
    };
    const loop: FuncDecl['body'][number] = {
      s: 'for',
      init: v(0),
      cond: { op: 'compare', type: boolT, cop: '<', a: ref('v'), b: lit(6) },
      update,
      body: [{ s: 'raw', wgsl: 'continue;' }],
    };
    const t: FuncDecl = {
      name: 't',
      params: [],
      ret: f32T,
      body: [loop, { s: 'return', expr: lit(1) }],
    };
    const module = { consts: [], structs: [], bindings: [], funcs: [io, t] };
    expect(emitModuleAt(module, 'O0')).toMatch(/for \(var v: f32 = 0\.0; [^\n]*io\(/);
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

  const loop = (cond: Expr, body: FuncDecl['body']): FuncDecl['body'][number] => {
    const i: Expr = { op: 'varref', type: i32T, name: 'i' };
    const next: Expr = { op: 'binop', type: i32T, bop: '+', a: i, b: int(1) };
    return {
      s: 'for',
      init: { s: 'var', name: 'i', type: i32T, init: int(0) },
      cond,
      update: { s: 'assign', target: i, expr: next },
      body,
    };
  };

  it('binds an operand before the operand that moves ahead of it', () => {
    const three: FuncDecl = {
      name: 'three',
      params: ['a', 'b', 'c'].map((name) => ({ name, type: f32T })),
      ret: f32T,
      body: [
        {
          s: 'return',
          expr: add(add(arg('a'), arg('b')), { ...add(arg('c'), lit(100)), bop: '*' } as Expr),
        },
      ],
    };
    const call = called(three, ref('v'), called(io, ref('v')), picked([[1, ref('v')]], lit(0)));
    runs([v(5), { s: 'return', expr: call }], 1, 606, [three]);
  });

  it('runs a writing arm in a loop header on every iteration', () => {
    const cond = compared('>', lit(4), chosen(xIs(1), called(io, ref('v')), lit(9)));
    const leave: FuncDecl['body'][number] = {
      s: 'if',
      arms: [{ cond: compared('>', ref('v'), lit(3)), body: [{ s: 'break' }] }],
    };
    runs([v(0), loop(cond, [leave]), { s: 'return', expr: ref('v') }], 1, 4);
  });

  it('lowers the scrutinee, the cases and the default of a switch', () => {
    const set = (value: Expr): FuncDecl['body'] => [{ s: 'assign', target: ref('v'), expr: value }];
    const scrut = { op: 'call', type: i32T, fn: 'i32', args: [picked([[7, lit(1)]], arg('x'))] };
    const body: FuncDecl['body'] = [
      v(0),
      {
        s: 'switch',
        scrut: scrut as Expr,
        cases: [{ values: [1], body: set(picked([[7, lit(70)]], lit(10))) }],
        defaultBody: set(picked([[3, lit(30)]], lit(20))),
      },
      { s: 'return', expr: ref('v') },
    ];
    for (const [x, want] of [
      [1, 10],
      [7, 70],
      [3, 30],
      [5, 20],
    ] as const)
      runs(body, x, want);
  });

  it('converts a scrutinee that is no integer', () => {
    const m = { ...picked([[1, lit(5)]], lit(6)), scrutinee: arg('x') } as Expr;
    expect(emitModuleAt(runs([{ s: 'return', expr: m }], 1, 5), 'O0')).toContain('switch i32(x)');
  });

  it('writes a chosen array into its own variable', () => {
    const type = { kind: 'array', elem: f32T, size: 2 } as const;
    const pair = (a: number, b: number): Expr => ({
      op: 'construct',
      type,
      args: [lit(a), lit(b)],
    });
    const expr = { ...chosen(xIs(1), pair(1, 2), pair(3, 4)), type } as Expr;
    const second: Expr = {
      op: 'index',
      type: f32T,
      base: { op: 'varref', type, name: 'ys' },
      idx: int(1),
    };
    const module = runs(
      [
        { s: 'let', name: 'ys', expr },
        { s: 'return', expr: second },
      ],
      1,
      2,
    );
    expect(emitModuleAt(module, 'O0')).not.toContain('_sel');
  });

  it('keeps the test in the body when the body holds raw text or the header declares the name', () => {
    const cond = (of: Expr): Expr =>
      compared('>', chosen(compared('>', of, lit(1)), called(costly, of), lit(2)), ref('v'));
    const count: Expr = {
      op: 'call',
      type: f32T,
      fn: 'f32',
      args: [{ op: 'varref', type: i32T, name: 'i' }],
    };
    const costly: FuncDecl = {
      ...io,
      name: 'costly',
      params: [{ name: 'm', type: f32T }],
      body: [{ s: 'return', expr: add(arg('m'), lit(1)) }],
    };
    const header = (body: FuncDecl['body'], of: Expr): string => {
      const steady: Extract<FuncDecl['body'][number], { s: 'for' }> = {
        ...(loop(cond(of), body) as Extract<FuncDecl['body'][number], { s: 'for' }>),
        update: { s: 'assign', target: ref('v'), expr: add(ref('v'), lit(1)) },
      };
      const t: FuncDecl = {
        name: 't',
        params: [{ name: 'x', type: f32T }],
        ret: f32T,
        body: [v(0), steady, { s: 'return', expr: ref('v') }],
      };
      return emitModuleAt({ consts: [], structs: [], bindings: [], funcs: [costly, t] }, 'O0');
    };
    expect(header([], arg('x'))).toMatch(/_sel0[^]*for \(/);
    expect(header([{ s: 'raw', wgsl: 'v += 1.0;' }], arg('x'))).toMatch(/for \([^]*var _sel0/);
    expect(header([], count)).toMatch(/for \([^]*var _sel0/);
  });
});
