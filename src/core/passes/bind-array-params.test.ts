import { describe, expect, it } from 'bun:test';
import type { BindingDecl, Expr, FuncDecl, ModuleDecl, Stmt } from '../ir/nodes.js';
import { f32T, u32T, type ShaderType } from '../ir/types.js';
import { emitModule, emitModuleAt } from '../backends/wgsl.js';
import { bindArrayParams } from './bind-array-params.js';

const arrayT: ShaderType = { kind: 'array', elem: f32T };
const param = (name: string, type: ShaderType): Expr => ({ op: 'param', name, type });
const ref = (name: string, type: ShaderType): Expr => ({ op: 'varref', name, type });
const lit = (value: number): Expr => ({ op: 'lit', type: u32T, value });
const litF = (value: number): Expr => ({ op: 'lit', type: f32T, value });
const at = (base: Expr, idx: Expr): Expr => ({ op: 'index', type: f32T, base, idx });
const call = (declRef: FuncDecl, ...args: Expr[]): Expr => ({
  op: 'call',
  type: declRef.ret,
  fn: declRef.name,
  args,
  declRef,
});
const helper = (name: string, body: Stmt[], ...others: FuncDecl['params'][number][]): FuncDecl => ({
  name,
  params: [{ name: 'p', type: arrayT }, ...others],
  ret: f32T,
  body,
});
const binding = (name: string, slot: number, access: 'read' | 'read_write'): BindingDecl => ({
  group: 0,
  binding: slot,
  name,
  space: 'storage',
  access,
  type: arrayT,
});
const entry = (...values: Expr[]): FuncDecl => ({
  name: 'main',
  params: [],
  ret: { kind: 'void' },
  stage: 'compute',
  workgroupSize: 1,
  attrs: ['@compute @workgroup_size(1)'],
  body: values.map((expr, i) => ({
    s: 'assign',
    target: at(ref('out', arrayT), lit(i)),
    expr,
  })),
});
const module = (...funcs: FuncDecl[]): ModuleDecl => ({
  consts: [],
  structs: [],
  bindings: [binding('out', 0, 'read_write'), binding('xs', 1, 'read'), binding('ys', 2, 'read')],
  funcs,
});
const read = helper('pick', [{ s: 'return', expr: at(param('p', arrayT), lit(0)) }]);
const xs = ref('xs', arrayT);
const ys = ref('ys', arrayT);

describe('bindArrayParams', () => {
  it('returns the same module when no function takes an array with no size', () => {
    const m = module(entry(at(xs, lit(0))));
    expect(bindArrayParams(m)).toBe(m);
  });

  it('makes one copy for each binding, and the first keeps the name', () => {
    const m = module(read, entry(call(read, xs), call(read, ys), call(read, xs)));
    const bound = bindArrayParams(m);
    expect(bound.funcs.map((f) => [f.name, f.params])).toEqual([
      ['pick', []],
      ['pick_', []],
      ['main', []],
    ]);
    expect(bound.funcs[0]!.body).toEqual([{ s: 'return', expr: at(xs, lit(0)) }]);
    expect(bound.funcs[1]!.body).toEqual([{ s: 'return', expr: at(ys, lit(0)) }]);
    expect(
      bound.funcs[2]!.body.map((s) => (s.s === 'assign' && s.expr.op === 'call' ? s.expr.fn : '')),
    ).toEqual(['pick', 'pick_', 'pick']);
  });

  it('follows the array through a function that hands it on', () => {
    const outer = helper('outer', [{ s: 'return', expr: call(read, param('p', arrayT)) }]);
    const bound = bindArrayParams(module(read, outer, entry(call(outer, ys))));
    expect(bound.funcs.every((f) => f.params.length === 0)).toBe(true);
    expect(emitModule(module(read, outer, entry(call(outer, ys))))).toContain('ys[0u]');
  });

  it('drops a function that takes an array and that nothing calls', () => {
    const bound = bindArrayParams(module(read, entry(at(xs, lit(0)))));
    expect(bound.funcs.map((f) => f.name)).toEqual(['main']);
  });

  it('renames a parameter and a local of the function that hide the binding', () => {
    const hides = helper(
      'hides',
      [
        { s: 'let', name: 'ys', expr: at(param('p', arrayT), param('xs', u32T)) },
        { s: 'return', expr: ref('ys', f32T) },
      ],
      { name: 'xs', type: u32T },
    );
    const first = bindArrayParams(module(hides, entry(call(hides, xs, lit(2))))).funcs[0]!;
    expect(first.params).toEqual([{ name: 'xs_', type: u32T }]);
    expect(first.body[0]).toEqual({ s: 'let', name: 'ys', expr: at(xs, param('xs_', u32T)) });
    const second = bindArrayParams(module(hides, entry(call(hides, ys, lit(2))))).funcs[0]!;
    expect(second.params).toEqual([{ name: 'xs', type: u32T }]);
    expect(second.body).toEqual([
      { s: 'let', name: 'ys_', expr: at(ys, param('xs', u32T)) },
      { s: 'return', expr: ref('ys_', f32T) },
    ]);
  });

  it.each(['max', 'mix', 'at$'])('gives the second copy of %s a name of its own', (name) => {
    const named = helper(name, read.body as Stmt[], { name: 'k', type: u32T });
    const wgsl = emitModule(module(named, entry(call(named, xs, lit(0)), call(named, ys, lit(0)))));
    expect(wgsl).toContain('xs[0u]');
    expect(wgsl).toContain('ys[0u]');
  });

  it('keeps a function that only writes its array through a pointer', () => {
    const writes: FuncDecl = {
      name: 'writes',
      params: [{ name: 'p', type: arrayT, mode: 'inout' }],
      ret: f32T,
      body: read.body,
    };
    const m = module(writes, entry(call(writes, ref('out', arrayT))));
    expect(bindArrayParams(m)).toBe(m);
  });

  const pointer = { name: 'p', type: arrayT, mode: 'inout' as const };
  const byReference = (name: string, body: Stmt[]): FuncDecl => ({
    name,
    params: [pointer],
    ret: f32T,
    body,
  });

  it('binds a function that takes its array by reference and hands it on by value', () => {
    const hands = byReference('hands', [{ s: 'return', expr: call(read, param('p', arrayT)) }]);
    const m = module(read, hands, entry(call(hands, ref('out', arrayT)), call(read, xs)));
    const bound = bindArrayParams(m);
    expect(bound.funcs.every((f) => f.params.length === 0)).toBe(true);
    expect(emitModuleAt(m, 'O0')).not.toContain('p: ');
  });

  it('drops a function that takes its array by reference and that nothing calls', () => {
    const m = module(byReference('unused', [...read.body]), entry(at(xs, lit(0))));
    expect(bindArrayParams(m).funcs.map((f) => f.name)).toEqual(['main']);
  });

  it('leaves a builtin call that has the name of a bound function', () => {
    const max = helper('max', [...read.body], { name: 'k', type: f32T });
    const builtin: Expr = { op: 'call', type: f32T, fn: 'max', args: [at(ys, lit(0)), litF(2)] };
    const wgsl = emitModuleAt(module(max, entry(call(max, xs, litF(1)), builtin)), 'O0');
    expect(wgsl).toMatch(/fn max_\(k: f32\)/);
    expect(wgsl).toContain('max(ys[0u], 2.0)');
  });

  it('keeps a copy off the name of an extern', () => {
    const named = helper('at$', [...read.body]);
    const m: ModuleDecl = {
      ...module(named, entry(call(named, xs), call(named, ys))),
      externs: [{ name: 'at_1', type: f32T }],
    };
    expect(bindArrayParams(m).funcs.map((f) => f.name)).toEqual(['at$', 'at_2', 'main']);
  });

  it('leaves the module as it is when a call hands on a place that is no binding', () => {
    const member: Expr = {
      op: 'member',
      type: arrayT,
      base: ref('block', { kind: 'struct', name: 'Block' }),
      field: 'items',
    };
    const m = module(read, entry(call(read, member)));
    expect(bindArrayParams(m)).toBe(m);
  });
});
