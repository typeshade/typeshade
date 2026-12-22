// Verifies: Rule 8.28, Rule 8.25
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../oracle.js';
import { compileModuleJs } from '../../cpu-codegen.js';
import { emitGlslModule } from '../glsl.js';
import { buildGlCompute } from '../../passes/gl-compute.js';
import { lowerForGlsl } from './lowering.js';
import { stageOf } from '../../ir/index.js';
import { eachExpr, eachStmtExpr } from '../../ir/visit.js';
import type { Expr, ModuleDecl, ShaderType } from '../../ir/index.js';
import { f32T, u32T } from '../../ir/index.js';
import { keepHelpers } from '../../testing/keep-helpers.js';

const EXAMPLE = `"use typeshade";
class Acc {
  v: array<f32, 16>;
  add(i: u32, x: f32) { this.v[i] = this.v[i] + x; }
  sum(): f32 { let s = 0.; for (let i: u32 = 0; i < 16; i++) s += this.v[i]; return s; }
}
interface VsOut { pos: builtin<"position">; uv: location<0, vec2>; }
@vertex export function vs(vi: builtin<"vertex_index">): VsOut {
  return { pos: vec4(0., 0., 0., 1.), uv: vec2(0., 0.) };
}
@fragment export function fs(p: builtin<"position">): location<0, vec4> {
  const acc = new Acc();
  for (let i: u32 = 0; i < 32; i++) acc.add(i % 16, f32(i) * p.x);
  return vec4(acc.sum(), 0., 0., 1.);
}`;

const ACC = `class Acc {
  v: array<f32, 4>;
  add(i: u32, x: f32) { this.v[i] = this.v[i] + x; }
  bump(): f32 { this.v[0] = this.v[0] + 1.; return this.v[0]; }
  sum(): f32 { let s = 0.; for (let i: u32 = 0; i < 4; i++) s += this.v[i]; return s; }
}`;

const STAGES = `interface VsOut { pos: builtin<"position">; uv: location<0, vec2>; }
@vertex export function vs(vi: builtin<"vertex_index">): VsOut {
  return { pos: vec4(0., 0., 0., 1.), uv: vec2(0., 0.) };
}
@fragment export function fs(v: VsOut): location<0, vec4> { return vec4(run(v.uv.x), 0., 0., 1.); }`;

const isPlaceType = (t: ShaderType): boolean =>
  (t.kind === 'struct' && !t.name.startsWith('DF64')) ||
  (t.kind === 'array' && t.size !== undefined);

function placeCopies(m: ModuleDecl): string[] {
  const lowered = lowerForGlsl(m);
  const byName = new Map(lowered.funcs.map((f) => [f.name, f]));
  const reached = new Set<string>();
  const work = lowered.funcs.filter((f) => stageOf(f) !== undefined).map((f) => f.name);
  while (work.length > 0) {
    const f = byName.get(work.pop()!);
    if (f === undefined) continue;
    for (const s of f.body)
      eachStmtExpr(s, (e) =>
        eachExpr(e, (x) => {
          if (x.op === 'call' && byName.has(x.fn) && !reached.has(x.fn)) {
            reached.add(x.fn);
            work.push(x.fn);
          }
        }),
      );
  }
  return lowered.funcs.flatMap((f) =>
    reached.has(f.name)
      ? f.params
          .filter((p) => isPlaceType(p.type))
          .map((p) => `${f.name}(${p.mode ?? 'in'} ${p.name})`)
      : [],
  );
}

function program(body: string): { module: ModuleDecl; fragment: string } {
  const halves = bothTake(`"use typeshade";\n${body}\n${STAGES}`);
  return { module: halves.result.module, fragment: halves.result.glsl!.fragment };
}

function oracle(m: ModuleDecl, x: number): number {
  const values = [
    compileModule(m, { precision: 'f64' }).fns.run!(x),
    compileModule(m, { precision: 'f32' }).fns.run!(x),
    compileModuleJs(m, { precision: 'f64' }).fns.run!(x),
  ] as number[];
  expect(values[1]).toBeCloseTo(values[0]!, 5);
  expect(values[2]).toBe(values[0]!);
  return values[0]!;
}

describe('GLSL ES 3.00 reads a struct or array local that a call takes as a place by its name (change 0199)', () => {
  it('the program of the proposal copies acc at no call', () => {
    const halves = bothTake(EXAMPLE);
    const glsl = halves.result.glsl!;
    expect(glsl.fragment).toContain('\nAcc fs_acc;\n');
    expect(glsl.fragment).toContain('void Acc_add_fs_acc(uint i, float x) {');
    expect(glsl.fragment).toContain('fs_acc.v[i] = (fs_acc.v[i] + x);');
    expect(glsl.fragment).toContain('float Acc_sum_fs_acc() {');
    expect(glsl.fragment).toContain(
      `  fs_acc = Acc(float[16](${Array.from({ length: 16 }, () => '0.0').join(', ')}));`,
    );
    expect(glsl.fragment).toContain('Acc_add_fs_acc((i % 16u), (float(i) * p.x));');
    expect(glsl.fragment).toContain('_ret = vec4(Acc_sum_fs_acc(), 0.0, 0.0, 1.0);');
    expect(glsl.fragment).not.toContain('inout Acc');
    expect(glsl.vertex).not.toContain('fs_acc');
    expect(placeCopies(halves.result.module)).toEqual([]);
    expect(halves.result.wgsl).toContain('fn Acc_add(self_: ptr<function, Acc>, i: u32, x: f32)');
  });

  const cases: readonly {
    readonly name: string;
    readonly body: string;
    readonly x: number;
    readonly value: number;
    readonly glsl: readonly string[];
  }[] = [
    {
      name: 'a local declared in a loop is assigned its initializer on each trip',
      body: `${ACC}
function run(x: f32): f32 { let t = 0.; for (let k: u32 = 0; k < u32(x * 4.); k++) { const a = new Acc(); a.add(k % 4, x); a.add(0, 1.); t += a.sum() * f32(k + 1); } return t; }`,
      x: 0.875,
      value: 1.875 + 2 * 1.875 + 3 * 1.875,
      glsl: [
        'Acc run_a;',
        '    run_a = Acc(float[4](0.0, 0.0, 0.0, 0.0));\n    Acc_add_run_a((k % 4u), x);',
        't += (Acc_sum_run_a() * float((k + 1u)));',
      ],
    },
    {
      name: 'a local declared with no initializer in a loop and assigned there',
      body: `${ACC}
function run(x: f32): f32 { let t = 0.; for (let k: u32 = 0; k < u32(x * 4.); k++) { let a: Acc; a = new Acc(); a.add(k % 4, x + f32(k)); t += a.sum(); } return t; }`,
      x: 0.875,
      value: 0.875 + 1.875 + 2.875,
      glsl: ['Acc run_a;', 'Acc_add_run_a((k % 4u), (x + float(k)));'],
    },
    {
      name: 'a helper that owns a moved local, called twice, starts it again at each call',
      body: `${ACC}
function own(x: f32, n: u32): f32 { const a = new Acc(); for (let k: u32 = 0; k < n; k++) a.add(1, x); return a.sum(); }
function run(x: f32): f32 { return own(x, u32(x * 4.)) * 10. + own(x + 1., u32(x * 4.)); }`,
      x: 0.5,
      value: 1 * 10 + 3,
      glsl: [
        'Acc own_a;',
        '  own_a = Acc(float[4](0.0, 0.0, 0.0, 0.0));\n  for (uint k = 0u; (k < n); k = (k + 1u)) {',
      ],
    },
    {
      name: 'an inner call that writes the local takes effect first (Rule 7.9)',
      body: `${ACC}
function run(x: f32): f32 { const a = new Acc(); a.add(1, x); a.add(0, a.bump()); return a.sum() * 10. + a.v[0]; }`,
      x: 0.5,
      value: 27,
      glsl: [
        'float _seq0 = Acc_bump_run_a();\n  Acc_add_run_a(0u, _seq0);',
        'float Acc_bump_run_a() {',
      ],
    },
    {
      name: 'two disjoint parts of one local, one of them written',
      body: `class P { a: array<f32, 2>; b: array<f32, 2>; }
function mix2(r: array<f32, 2>, w: array<f32, 2>, x: f32): f32 { w[0] = r[0] + x; w[1] = r[1] * x; return r[0] + w[1]; }
function run(x: f32): f32 { const p = new P(); p.a[0] = 2.; p.a[1] = 3.; const s = mix2(p.a, p.b, x); return s + p.b[0] * 100. + p.b[1]; }`,
      x: 0.5,
      value: 3.5 + 250 + 1.5,
      glsl: ['float mix2_run_p_b_run_p_a(float x) {', 'run_p.b[0] = (run_p.a[0] + x);'],
    },
    {
      name: 'a local captured by a local function that writes it (Rule 8.17)',
      body: `${ACC}
function run(x: f32): f32 { const a = new Acc(); const f = (i: u32) => { a.add(i, x); }; f(0); f(2); f(2); return a.sum() + a.v[2]; }`,
      x: 0.5,
      value: 2.5,
      glsl: ['void run_f_run_a(float x, uint i) {\n  Acc_add_run_a(i, x);', 'run_f_run_a(x, 2u);'],
    },
    {
      name: 'a local of the same name in a nested block is another variable',
      body: `${ACC}
function run(x: f32): f32 { const a = new Acc(); a.add(0, x); let t = a.sum(); if (x > -100.) { const a = new Acc(); a.add(1, 5.); t += a.sum() * 10.; } a.add(0, 1.); return t + a.sum() * 100.; }`,
      x: 0.5,
      value: 0.5 + 50 + 150,
      glsl: ['Acc run_a;\nAcc run_a_1;', 'Acc_add_run_a_1(1u, 5.0);', 'Acc_add_run_a(0u, 1.0);'],
    },
    {
      name: 'the name avoids a module variable that already has it',
      body: `${ACC}
let run_a: f32 = 2.;
function run(x: f32): f32 { const a = new Acc(); a.add(3, x); return a.sum() + run_a; }`,
      x: 0.5,
      value: 2.5,
      glsl: ['float run_a = 2.0;\nAcc run_a_2;', 'Acc_add_run_a_2(3u, x);'],
    },
  ];

  for (const c of cases)
    it(c.name, () => {
      const out = program(c.body);
      expect(oracle(out.module, c.x)).toBeCloseTo(c.value, 5);
      for (const text of c.glsl) expect(out.fragment).toContain(text);
      expect(placeCopies(out.module)).toEqual([]);
    });

  it('a local of a helper both stages reach is declared in each stage, and one only the fragment stage reaches in that stage only', () => {
    const halves = bothTake(`"use typeshade";
${ACC}
function own(x: f32, n: u32): f32 { const a = new Acc(); for (let k: u32 = 0; k < n; k++) a.add(k % 4, x); return a.sum(); }
function onlyFs(x: f32, n: u32): f32 { const b = new Acc(); for (let k: u32 = 0; k < n; k++) b.add(k % 4, x); return b.sum(); }
declare const u: uniform<{ n: u32 }>;
interface VsOut { pos: builtin<"position">; w: location<0, f32>; }
@vertex export function vs(vi: builtin<"vertex_index">): VsOut {
  return { pos: vec4(0., 0., 0., 1.), w: own(f32(vi), u.n) };
}
@fragment export function fs(v: VsOut): location<0, vec4> { return vec4(own(v.w, u.n), onlyFs(v.w, u.n), 0., 1.); }`);
    const glsl = halves.result.glsl!;
    expect(glsl.vertex).toContain('\nAcc own_a;\n');
    expect(glsl.vertex).not.toContain('onlyFs_b');
    expect(glsl.fragment).toContain('\nAcc own_a;\nAcc onlyFs_b;\n');
  });

  it('the pass program of Rule 11.8 reads a moved local of a helper by its name', () => {
    const halves = bothTake(`"use typeshade";
${ACC}
declare const xs: storage<array<f32>>;
declare const out: storage<array<f32>, "read_write">;
function fill(x: f32, n: u32): f32 { const a = new Acc(); for (let k: u32 = 0; k < n; k++) a.add(k % 4, x); return a.sum(); }
@compute([8, 1, 1]) export function main(gid: builtin<"global_invocation_id">): void {
  out[gid.x] = fill(xs[gid.x], gid.x);
}`);
    const vertex = buildGlCompute(halves.result.module, 'main').vertex;
    expect(vertex).toContain('\nAcc fill_a;\n');
    expect(vertex).toContain('void Acc_add_fill_a(uint i, float x) {');
    expect(vertex).not.toContain('inout Acc');
  });

  it('the portable fragment path reads a moved local by its name', () => {
    const halves = bothTake(`"use typeshade";
${ACC}
declare const u: uniform<vec4u>;
declare const xs: storage<array<f32>>;
declare const out: storage<array<u32>, "read_write">;
function fill(x: f32, n: u32): u32 { const a = new Acc(); a.v[n % 4] = x; return u32(a.sum()); }
@compute([64, 1, 1]) export function main(gid: builtin<"global_invocation_id">): void {
  out[gid.x] = fill(xs[gid.x], u.x);
}`);
    const m = halves.result.module;
    const portable: ModuleDecl = {
      ...m,
      funcs: m.funcs.map((f) => (f.name === 'main' ? { ...f, portable: true } : f)),
    };
    const glsl = emitGlslModule(portable, 'fragment');
    expect(glsl).toContain('\nAcc main_i1_a;\n');
    expect(glsl).toContain('float Acc_sum_main_i1_a() {');
    expect(glsl).toContain('main_i1_a.v[(_i1a1 % 4u)] = _i1a0;');
    expect(glsl).not.toContain('(Acc self_');
  });

  it('a local declared with no initializer starts at the zero of its type (Rule 7.6)', () => {
    const pair: ShaderType = { kind: 'struct', name: 'Pair' };
    const p: Expr = { op: 'varref', type: pair, name: 'p' };
    const module: ModuleDecl = {
      consts: [],
      structs: [
        {
          name: 'Pair',
          fields: [
            { name: 'a', type: f32T },
            { name: 'b', type: { kind: 'array', elem: u32T, size: 2 } },
          ],
        },
      ],
      bindings: [],
      funcs: [
        {
          name: 'first',
          params: [{ name: 'q', type: pair }],
          ret: f32T,
          body: [
            {
              s: 'return',
              expr: {
                op: 'member',
                type: f32T,
                base: { op: 'param', type: pair, name: 'q' },
                field: 'a',
              },
            },
          ],
        },
        {
          name: 'h',
          params: [],
          ret: f32T,
          body: [
            { s: 'var', name: 'p', type: pair },
            { s: 'return', expr: { op: 'call', type: f32T, fn: 'first', args: [p] } },
          ],
        },
      ],
    };
    const glsl = keepHelpers(() => emitGlslModule(module))();
    expect(glsl).toContain('\nPair h_p;\n');
    expect(glsl).toContain('  h_p = Pair(0.0, uint[2](0u, 0u));');
    expect(glsl).toContain('float first_h_p() {\n  return h_p.a;');
  });

  it('a local in a loop starts at the zero of its type on each trip (Rule 7.6)', () => {
    const pair: ShaderType = { kind: 'struct', name: 'Pair' };
    const boolT: ShaderType = { kind: 'scalar', scalar: 'bool' };
    const p: Expr = { op: 'varref', type: pair, name: 'p' };
    const t: Expr = { op: 'varref', type: f32T, name: 't' };
    const k: Expr = { op: 'varref', type: u32T, name: 'k' };
    const q: Expr = { op: 'param', type: pair, name: 'q' };
    const qa: Expr = { op: 'member', type: f32T, base: q, field: 'a' };
    const one: Expr = { op: 'lit', type: f32T, value: 1 };
    const module: ModuleDecl = {
      consts: [],
      structs: [{ name: 'Pair', fields: [{ name: 'a', type: f32T }] }],
      bindings: [],
      funcs: [
        {
          name: 'first',
          params: [{ name: 'q', type: pair }],
          ret: f32T,
          body: [{ s: 'return', expr: qa }],
        },
        {
          name: 'bump',
          params: [{ name: 'q', type: pair, mode: 'inout' }],
          ret: { kind: 'void' } as ShaderType,
          body: [
            { s: 'assign', target: qa, expr: { op: 'binop', type: f32T, bop: '+', a: qa, b: one } },
          ],
        },
        {
          name: 'run',
          params: [{ name: 'n', type: u32T }],
          ret: f32T,
          body: [
            { s: 'var', name: 't', type: f32T, init: { op: 'lit', type: f32T, value: 0 } },
            {
              s: 'for',
              init: { s: 'var', name: 'k', type: u32T, init: { op: 'lit', type: u32T, value: 0 } },
              cond: {
                op: 'compare',
                type: boolT,
                cop: '<',
                a: k,
                b: { op: 'param', type: u32T, name: 'n' },
              },
              update: {
                s: 'assign',
                target: k,
                expr: {
                  op: 'binop',
                  type: u32T,
                  bop: '+',
                  a: k,
                  b: { op: 'lit', type: u32T, value: 1 },
                },
              },
              body: [
                { s: 'var', name: 'p', type: pair },
                {
                  s: 'assign',
                  target: t,
                  expr: {
                    op: 'binop',
                    type: f32T,
                    bop: '+',
                    a: t,
                    b: { op: 'call', type: f32T, fn: 'first', args: [p] },
                  },
                },
                {
                  s: 'call',
                  expr: { op: 'call', type: { kind: 'void' } as ShaderType, fn: 'bump', args: [p] },
                },
              ],
            },
            { s: 'return', expr: t },
          ],
        },
      ],
    };
    expect(compileModule(module).fns.run!(3)).toBe(0);
    const glsl = keepHelpers(() => emitGlslModule(module))();
    expect(glsl).toContain('\nPair run_p;\n');
    expect(glsl).toMatch(/for \(uint k = 0u; [^\n]*\{\n {4}run_p = Pair\(0\.0\);/);
    expect(glsl).toContain('void bump_run_p() {');
  });

  it('the name avoids a varying of the stage', () => {
    const halves = bothTake(`"use typeshade";
${ACC}
function light(x: f32): f32 { const dir = new Acc(); dir.add(0, x); return dir.v[0]; }
interface VsOut { pos: builtin<"position">; light_dir: location<0, vec2>; }
@vertex export function vs(vi: builtin<"vertex_index">): VsOut {
  return { pos: vec4(0., 0., 0., 1.), light_dir: vec2(0., 0.) };
}
@fragment export function fs(v: VsOut): location<0, vec4> { return vec4(light(v.light_dir.x), 0., 0., 1.); }`);
    const fragment = halves.result.glsl!.fragment;
    expect(fragment).toContain('\nAcc light_dir_2;\n');
    expect(fragment).toContain('in vec2 light_dir;');
  });

  it('the name avoids a global the writer declares', () => {
    const halves = bothTake(`"use typeshade";
${ACC}
function typeshade(x: f32): f32 { const first_instance = new Acc(); first_instance.add(1, x); return first_instance.sum(); }
interface VsOut { pos: builtin<"position">; w: location<0, f32>; }
@vertex export function vs(ii: builtin<"instance_index">): VsOut {
  return { pos: vec4(0., 0., 0., 1.), w: typeshade(f32(ii)) };
}
@fragment export function fs(v: VsOut): location<0, vec4> { return vec4(v.w, 0., 0., 1.); }`);
    const vertex = halves.result.glsl!.vertex;
    expect(vertex).toContain('\nAcc typeshade_first_instance_2;\n');
    expect(vertex).toContain('uniform highp uint typeshade_first_instance;');
  });

  it('the copy of a function a moved local reaches avoids the name of another moved local', () => {
    const out = program(`${ACC}
function foo_bar(q: Acc, n: u32): f32 { let s = 0.; for (let k: u32 = 0; k < n; k++) s += q.v[k % 4] * f32(k); return s; }
function foo(x: f32): f32 { const bar_run_a = new Acc(); bar_run_a.add(0, x); bar_run_a.add(1, x); return foo_bar(bar_run_a, u32(x * 8.)); }
function run(x: f32): f32 { const a = new Acc(); a.add(0, x); a.add(2, x); return foo_bar(a, u32(x * 8.)) + foo(x); }`);
    expect(out.fragment).toContain('\nAcc foo_bar_run_a;\n');
    expect(out.fragment).toContain('float foo_bar_run_a_2(uint n) {');
    expect(oracle(out.module, 0.5)).toBeCloseTo(1.5, 5);
  });

  it('a local of a function that holds a raw statement stays a local', () => {
    const pair: ShaderType = { kind: 'struct', name: 'Pair' };
    const p: Expr = { op: 'varref', type: pair, name: 'p' };
    const module: ModuleDecl = {
      consts: [],
      structs: [{ name: 'Pair', fields: [{ name: 'a', type: f32T }] }],
      bindings: [],
      funcs: [
        {
          name: 'first',
          params: [{ name: 'q', type: pair }],
          ret: f32T,
          body: [
            {
              s: 'return',
              expr: {
                op: 'member',
                type: f32T,
                base: { op: 'param', type: pair, name: 'q' },
                field: 'a',
              },
            },
          ],
        },
        {
          name: 'h',
          params: [],
          ret: f32T,
          body: [
            { s: 'var', name: 'p', type: pair },
            { s: 'raw', wgsl: 'p.a = 2.0;', glsl: 'p.a = 2.0;' },
            { s: 'return', expr: { op: 'call', type: f32T, fn: 'first', args: [p] } },
          ],
        },
      ],
    };
    const glsl = keepHelpers(() => emitGlslModule(module))();
    expect(glsl).not.toContain('h_p');
    expect(glsl).toContain('p.a = 2.0;');
    expect(glsl).toContain('first(p)');
  });
});
