// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import type { Expr, ModuleDecl, Stmt } from '../ir/index.js';
import { f32T, vec2fT } from '../ir/index.js';
import { smoothstepEqualEdges } from './smoothstep-helper.js';

const lit = (value: number): Expr => ({ op: 'lit', type: f32T, value });
const pair = (a: number, b: number): Expr => ({
  op: 'construct',
  type: vec2fT,
  args: [lit(a), lit(b)],
});
const x1: Expr = { op: 'param', type: f32T, name: 'x' };
const x2: Expr = { op: 'param', type: vec2fT, name: 'x' };
const call = (lo: Expr, hi: Expr, x: Expr): Expr => ({
  op: 'call',
  type: x.type,
  fn: 'smoothstep',
  args: [lo, hi, x],
});
const module = (body: Stmt[], consts: ModuleDecl['consts'] = []): ModuleDecl => ({
  consts,
  structs: [],
  bindings: [],
  funcs: [{ name: 'k', params: [{ name: 'x', type: f32T }], ret: f32T, body }],
});
const ret = (expr: Expr): Stmt => ({ s: 'return', expr });
const returned = (m: ModuleDecl): Expr => {
  const s = m.funcs.at(-1)!.body.at(-1)!;
  if (s.s !== 'return' || s.expr === undefined) throw new Error('no return');
  return s.expr;
};
const namesOf = (m: ModuleDecl): string[] => m.funcs.map((f) => f.name);

describe('smoothstepEqualEdges decides each call from what it can prove (Rule 11.27)', () => {
  it('keeps the bare call for constant edges that differ in every component', () => {
    const m = module([ret(call(lit(0), lit(1), x1))]);
    expect(smoothstepEqualEdges(m)).toEqual(m);
    const v = module([ret(call(pair(0, 0.5), pair(1, 2), x2))]);
    expect(smoothstepEqualEdges(v)).toEqual(v);
  });

  it('writes the settled value alone for constant edges that are equal in every component', () => {
    const r = returned(smoothstepEqualEdges(module([ret(call(lit(0.25), lit(0.25), x1))])));
    expect(r.op).toBe('construct');
    expect(JSON.stringify(r)).toContain('"cop":">"');
    expect(JSON.stringify(r)).not.toContain('smoothstep');
  });

  it('settles edges that differ only after rounding to f32', () => {
    const r = returned(smoothstepEqualEdges(module([ret(call(lit(0.1), lit(0.1 + 1e-12), x1))])));
    expect(r.op).toBe('construct');
  });

  it('calls a helper when an edge is not constant', () => {
    const p: Expr = { op: 'param', type: f32T, name: 'lo' };
    const m = smoothstepEqualEdges(module([ret(call(p, lit(1), x1))]));
    expect(namesOf(m)).toEqual(['_smoothstep_f32', 'k']);
    const r = returned(m);
    expect(r.op === 'call' && r.fn).toBe('_smoothstep_f32');
  });

  it('calls a helper for the whole vector when the edges are equal in some components', () => {
    const m = smoothstepEqualEdges(module([ret(call(pair(0, 0.5), pair(1, 0.5), x2))]));
    expect(namesOf(m)).toEqual(['_smoothstep_vec2', 'k']);
  });

  it('emits one helper for each operand type, however many calls use it', () => {
    const p: Expr = { op: 'param', type: f32T, name: 'lo' };
    const inner = call(p, p, x1);
    const body = [ret(call(p, inner, x1))];
    expect(namesOf(smoothstepEqualEdges(module(body))).filter((n) => n.startsWith('_s'))).toEqual([
      '_smoothstep_f32',
    ]);
  });

  it('reads a module constant as a constant edge', () => {
    const consts: ModuleDecl['consts'] = [
      { name: 'K', type: f32T, wgslValue: 0.5, cpuValue: 0.5, valueExpr: lit(0.5) },
    ];
    const k: Expr = { op: 'constref', type: f32T, name: 'K' };
    expect(returned(smoothstepEqualEdges(module([ret(call(k, k, x1))], consts))).op).toBe(
      'construct',
    );
    expect(smoothstepEqualEdges(module([ret(call(k, lit(1), x1))], consts)).funcs).toHaveLength(1);
  });

  it('reads a local let of a constant as a constant edge', () => {
    const v: Expr = { op: 'varref', type: f32T, name: '_cse0' };
    const let0: Stmt = { s: 'let', name: '_cse0', expr: lit(0.5) };
    expect(returned(smoothstepEqualEdges(module([let0, ret(call(v, v, x1))]))).op).toBe(
      'construct',
    );
    expect(smoothstepEqualEdges(module([let0, ret(call(v, lit(1), x1))])).funcs).toHaveLength(1);
  });

  it('does not read a let that two blocks declare under one name', () => {
    const v: Expr = { op: 'varref', type: f32T, name: 'a' };
    const first: Stmt = { s: 'let', name: 'a', expr: lit(0.5) };
    const second: Stmt = { s: 'let', name: 'a', expr: lit(2) };
    const cond: Expr = { op: 'lit', type: { kind: 'scalar', scalar: 'bool' }, value: true };
    const nested: Stmt = { s: 'if', arms: [{ cond, body: [second] }] };
    const m = smoothstepEqualEdges(module([first, nested, ret(call(v, lit(0.5), x1))]));
    expect(namesOf(m)).toEqual(['_smoothstep_f32', 'k']);
  });

  it('does not read a var as a constant edge', () => {
    const v: Expr = { op: 'varref', type: f32T, name: 'a' };
    const decl: Stmt = { s: 'var', name: 'a', type: f32T, init: lit(0.5) };
    const m = smoothstepEqualEdges(module([decl, ret(call(v, v, x1))]));
    expect(namesOf(m)).toEqual(['_smoothstep_f32', 'k']);
  });

  it('keeps a call of the module own function named smoothstep', () => {
    const own = { ...call(lit(1), lit(1), x1) } as Extract<Expr, { op: 'call' }>;
    const m = module([ret({ ...own, declRef: m0() })]);
    expect(smoothstepEqualEdges(m)).toEqual(m);
  });

  it('names the helper apart from a function the module declares', () => {
    const p: Expr = { op: 'param', type: f32T, name: 'lo' };
    const m = module([ret(call(p, lit(1), x1))]);
    const taken = { ...m, funcs: [{ ...m.funcs[0]!, name: '_smoothstep_f32' }] };
    expect(namesOf(smoothstepEqualEdges(taken))).toEqual(['_smoothstep_f32_', '_smoothstep_f32']);
  });

  it('numbers the helper name and never writes two underscores in a row', () => {
    const p: Expr = { op: 'param', type: f32T, name: 'lo' };
    const m = module([ret(call(p, lit(1), x1))]);
    const names = ['_smoothstep_f32', '_smoothstep_f32_'];
    const taken = {
      ...m,
      funcs: [...names.map((name) => ({ ...m.funcs[0]!, name })), m.funcs[0]!],
    };
    const helper = namesOf(smoothstepEqualEdges(taken))[0]!;
    expect(helper).toBe('_smoothstep_f32_1');
    expect(helper).not.toContain('__');
  });
});

function m0(): NonNullable<Extract<Expr, { op: 'call' }>['declRef']> {
  return { name: 'smoothstep', params: [], ret: f32T, body: [] };
}
