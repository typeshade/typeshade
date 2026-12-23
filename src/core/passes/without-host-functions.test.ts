import { describe, expect, it } from 'bun:test';
import type { BindingDecl, Expr, FuncDecl, ModuleDecl, Stmt } from '../ir/nodes.js';
import { f32T, u32T, type ShaderType } from '../ir/types.js';
import { emitModuleAt } from '../backends/wgsl.js';
import { withoutHostFunctions } from './without-host-functions.js';

const arrayT: ShaderType = { kind: 'array', elem: f32T };
const param = (name: string, type: ShaderType): Expr => ({ op: 'param', name, type });
const ref = (name: string, type: ShaderType): Expr => ({ op: 'varref', name, type });
const lit = (value: number): Expr => ({ op: 'lit', type: u32T, value });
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
const out = ref('out', arrayT);

const pointer = { name: 'p', type: arrayT, mode: 'inout' as const };
const byReference = (name: string, body: Stmt[]): FuncDecl => ({
  name,
  params: [pointer],
  ret: f32T,
  body,
});

describe('withoutHostFunctions', () => {
  it('returns the same module when no function takes an array with no size', () => {
    const m = module(entry(at(xs, lit(0))));
    expect(withoutHostFunctions(m)).toBe(m);
  });

  it('drops a function that takes an array and that nothing emitted calls', () => {
    const outer = helper('outer', [{ s: 'return', expr: call(read, param('p', arrayT)) }]);
    const unused = byReference('unused', [...read.body]);
    const m = module(read, outer, unused, entry(at(xs, lit(0))));
    expect(withoutHostFunctions(m).funcs.map((f) => f.name)).toEqual(['main']);
  });

  it('keeps a function that an entry reaches through another', () => {
    const outer = helper('outer', [{ s: 'return', expr: call(read, param('p', arrayT)) }]);
    const m = module(read, outer, entry(call(outer, xs)));
    expect(withoutHostFunctions(m).funcs.map((f) => f.name)).toEqual(['pick', 'outer', 'main']);
  });
});

describe('a function that takes an array with no size, in WGSL', () => {
  const wgslOf = (...funcs: FuncDecl[]): string => emitModuleAt(module(...funcs), 'O0');

  it('takes a pointer, one function for each kind of binding its calls name', () => {
    const wgsl = wgslOf(read, entry(call(read, xs), call(read, ys), call(read, out)));
    expect(wgsl).toContain('fn pick_storage_read(p: ptr<storage, array<f32>, read>)');
    expect(wgsl).toContain('fn pick_storage(p: ptr<storage, array<f32>, read_write>)');
    expect(wgsl).toContain('pick_storage_read(&ys)');
  });

  it('hands on a pointer that it takes by reference', () => {
    const hands = byReference('hands', [{ s: 'return', expr: call(read, param('p', arrayT)) }]);
    const wgsl = wgslOf(read, hands, entry(call(hands, out)));
    expect(wgsl).toContain('fn pick(p: ptr<storage, array<f32>, read_write>)');
    expect(wgsl).toContain('pick(p)');
  });

  it.each(['max', 'mix', 'at$'])('spells the function %s once for two arrays', (name) => {
    const named = helper(name, [...read.body], { name: 'k', type: u32T });
    const wgsl = wgslOf(named, entry(call(named, xs, lit(0)), call(named, ys, lit(0))));
    expect(wgsl.match(/^fn (?!main)/gm)).toHaveLength(1);
  });
});
