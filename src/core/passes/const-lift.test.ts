// Verifies: Rule 6.3 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 6.5 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 7.4 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import type { Expr, FuncDecl, ModuleDecl, ShaderType, Stmt } from '../ir/index.js';
import { f32T } from '../ir/index.js';
import { liftConstants, settleConstExprs } from './const-expr.js';

const f = (value: number): Expr => ({ op: 'lit', type: f32T, value });
const call = (fn: string, ...args: Expr[]): Expr => ({ op: 'call', type: f32T, fn, args });
const times = (a: Expr, b: Expr): Expr => ({ op: 'binop', type: f32T, bop: '*', a, b });
const constref = (name: string): Expr => ({ op: 'constref', type: f32T, name });
const varref = (name: string, type: ShaderType = f32T): Expr => ({ op: 'varref', type, name });
const ret = (expr: Expr): Stmt => ({ s: 'return', expr });
const assign = (name: string, expr: Expr): Stmt => ({
  s: 'assign',
  target: varref(name),
  expr,
});
const decl = (name: string, valueExpr: Expr) => ({
  name,
  type: f32T,
  wgslValue: 0,
  cpuValue: 0,
  valueExpr,
});

const helper = (name: string, body: Stmt[]): FuncDecl => ({ name, params: [], ret: f32T, body });
const entry = (name: string, body: Stmt[]): FuncDecl => ({
  name,
  params: [],
  ret: f32T,
  body,
  stage: 'fragment',
});

const SQRT_MINUS_ONE = call('sqrt', f(-1));
const names = (body: readonly Stmt[]): string[] =>
  body.flatMap((s) => (s.s === 'let' ? [s.name] : []));

const moduleOf = (extra: Partial<ModuleDecl>): ModuleDecl => ({
  consts: [],
  structs: [],
  bindings: [],
  funcs: [],
  ...extra,
});

describe('liftConstants (change 0169, P1, P2)', () => {
  const m = moduleOf({
    consts: [
      decl('K', SQRT_MINUS_ONE),
      decl('L', times(constref('K'), f(2))),
      decl('M', times(f(2), f(3))),
    ],
    vars: [
      { name: 'v', type: f32T, init: call('acos', f(1.5)), space: 'private' } as never,
      { name: 'w', type: f32T, init: f(3), space: 'private' } as never,
    ],
    funcs: [
      helper('h', [ret(times(constref('L'), constref('M')))]),
      entry('e', [ret(constref('K'))]),
      entry('plain', [ret(f(1))]),
    ],
  });
  const out = liftConstants(m);

  it('removes a tainted constant from the module and keeps an untainted one', () => {
    expect(out.consts.map((c) => c.name)).toEqual(['M']);
  });

  it('takes a constant and a variable that call a function of the module, which WGSL refuses there', () => {
    const lifted = liftConstants(
      moduleOf({
        consts: [decl('C', times(call('own'), f(2))), decl('P', times(f(2), f(3)))],
        vars: [{ name: 'v', type: f32T, init: call('own'), space: 'private' } as never],
        funcs: [helper('own', [ret(f(1))]), entry('e', [ret(times(constref('C'), varref('v')))])],
      }),
    );
    expect(lifted.consts.map((c) => c.name)).toEqual(['P']);
    expect(lifted.vars!.map((v) => v.init)).toEqual([undefined]);
    expect(lifted.funcs[1]!.body).toEqual([
      { s: 'let', name: '_k_C', expr: times(call('own'), f(2)) },
      assign('v', call('own')),
      ret(times(varref('_k_C'), varref('v'))),
    ]);
  });

  it('starts a function with the lets it reads, through another tainted constant, in declaration order', () => {
    const [h, e, plain] = out.funcs as [FuncDecl, FuncDecl, FuncDecl];
    expect(names(h.body)).toEqual(['_k_K', '_k_L']);
    expect(h.body.at(-1)).toEqual(ret(times(varref('_k_L'), constref('M'))));
    expect(names(e.body)).toEqual(['_k_K']);
    expect(names(plain.body)).toEqual([]);
  });

  it('strips the initializer of a tainted variable and keeps an untainted one', () => {
    expect(out.vars!.map((v) => [v.name, v.init === undefined])).toEqual([
      ['v', true],
      ['w', false],
    ]);
  });

  it('starts each entry, and no helper, with the assignment of the tainted variable', () => {
    const [h, e, plain] = out.funcs as [FuncDecl, FuncDecl, FuncDecl];
    const prologue = assign('v', call('acos', f(1.5)));
    expect(e.body).toContainEqual(prologue);
    expect(plain.body[0]).toEqual(prologue);
    expect(h.body).not.toContainEqual(prologue);
  });

  it('changes nothing a second time, and returns the module itself when nothing is tainted', () => {
    expect(liftConstants(out)).toEqual(out);
    const calm = moduleOf({ consts: [decl('M', f(2))], funcs: [entry('e', [ret(f(1))])] });
    expect(liftConstants(calm)).toBe(calm);
  });

  it('gives a tainted variable that reads a tainted constant the let of the constant', () => {
    const reads = moduleOf({
      consts: [decl('K', SQRT_MINUS_ONE)],
      vars: [
        { name: 'v', type: f32T, init: times(constref('K'), f(2)), space: 'private' } as never,
      ],
      funcs: [entry('e', [ret(varref('v'))])],
    });
    const body = liftConstants(reads).funcs[0]!.body;
    expect(body).toEqual([
      { s: 'let', name: '_k_K', expr: SQRT_MINUS_ONE },
      assign('v', times(varref('_k_K'), f(2))),
      ret(varref('v')),
    ]);
  });
});

describe('settleConstExprs after the lift (change 0169, P7)', () => {
  it('binds the operands inside the lifted lets', () => {
    const out = settleConstExprs(
      moduleOf({
        consts: [decl('K', SQRT_MINUS_ONE)],
        funcs: [entry('e', [ret(constref('K'))])],
      }),
    );
    const body = out.funcs[0]!.body;
    expect(body.map((s) => (s.s === 'let' ? s.name : s.s))).toEqual(['_c2', '_k_K', 'return']);
    expect(body[1]).toEqual({ s: 'let', name: '_k_K', expr: call('sqrt', varref('_c2')) });
  });

  it('lifts a float division by a constant zero and binds its dividend', () => {
    const over: Expr = { op: 'binop', type: f32T, bop: '/', a: f(1), b: f(0) };
    const out = settleConstExprs(
      moduleOf({
        consts: [decl('K', over)],
        funcs: [entry('e', [ret(constref('K'))])],
      }),
    );
    expect(out.consts).toEqual([]);
    expect(out.funcs[0]!.body.slice(0, 2)).toEqual([
      { s: 'let', name: '_c2', expr: f(1) },
      { s: 'let', name: '_k_K', expr: { ...over, a: varref('_c2') } },
    ]);
  });

  it('picks the name of a lifted let that no extern, constant or local has', () => {
    const out = liftConstants(
      moduleOf({
        consts: [decl('K', SQRT_MINUS_ONE), decl('_k_K', f(1))],
        externs: [{ name: '_k_K_', type: f32T } as never],
        funcs: [entry('e', [ret(times(constref('K'), constref('_k_K')))])],
      }),
    );
    expect(names(out.funcs[0]!.body)).toEqual(['_k_K_1']);
  });
});
