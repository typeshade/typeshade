// Verifies: Rule 8.4 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import type { Expr, FuncDecl } from '../ir/index.js';
import { u32T, type ShaderType } from '../ir/types.js';
import {
  cycleMembers,
  cycleOf,
  hasMachineShape,
  lowerRecursion,
  RecursionRefusal,
} from './recursion.js';
import { recursiveGroups } from './recursion/groups.js';

const call = (fn: string, ...args: Expr[]): Expr => ({ op: 'call', type: u32T, fn, args });
const n: Expr = { op: 'param', type: u32T, name: 'n' };
const fn = (name: string, body: FuncDecl['body'], mode?: 'inout'): FuncDecl => ({
  name,
  params: [{ name: 'n', type: u32T, ...(mode === undefined ? {} : { mode }) }],
  ret: u32T,
  body,
});
const ret = (e: Expr): FuncDecl['body'] => [{ s: 'return', expr: e }];

describe('the pass that lowers a call cycle (change 0163)', () => {
  it('finds a self-cycle and a mutual cycle, and no other function', () => {
    const funcs = [
      fn('self', ret(call('self', n))),
      fn('a', ret(call('b', n))),
      fn('b', ret(call('a', n))),
      fn('plain', ret(call('self', n))),
    ];
    expect(recursiveGroups(funcs).map((g) => g.map((f) => f.name).sort())).toEqual([
      ['self'],
      ['a', 'b'],
    ]);
  });

  it('returns an acyclic module as it is', () => {
    const funcs = [fn('h', ret(n)), fn('g', ret(call('h', n)))];
    const out = lowerRecursion({ funcs, vars: [], structs: [] });
    expect(out.funcs).toBe(funcs);
  });

  it('keeps the functions of a cycle as written, and no JSON holds them', () => {
    const funcs = [fn('a', ret(call('b', n))), fn('b', ret(call('a', n))), fn('h', ret(n))];
    const out = lowerRecursion({ funcs, vars: [], structs: [] });
    const machine = out.funcs.find((f) => cycleOf(f) !== undefined)!;
    expect(cycleOf({ ...machine })).toEqual(funcs.slice(0, 2));
    expect(out.funcs.filter(hasMachineShape)).toEqual([machine]);
    expect(cycleMembers(out.funcs)).toEqual(funcs.slice(0, 2));
    expect(Object.keys(machine)).toEqual(['name', 'params', 'ret', 'body']);
  });

  it('keeps the name and signature of each function and adds one machine for the cycle', () => {
    const funcs = [
      fn('a', ret(call('b', n))),
      fn('b', ret(call('a', n))),
      fn('top', ret(call('a', n))),
    ];
    const out = lowerRecursion({ funcs, vars: [], structs: [] });
    expect(out.funcs.map((f) => f.name).slice(0, 3)).toEqual(['a', 'b', 'top']);
    expect(out.funcs).toHaveLength(4);
    const own = (name: string): readonly string[] =>
      JSON.stringify(out.funcs.find((f) => f.name === name)!.body).match(/"fn":"(\w+)"/g) ?? [];
    expect(own('a')).toEqual(['"fn":"_rs_run"']);
  });

  it('refuses a parameter that the function writes through, as not supported yet', () => {
    const funcs = [fn('w', ret(call('w', n)), 'inout')];
    expect(() => lowerRecursion({ funcs, vars: [], structs: [] })).toThrow(RecursionRefusal);
    expect(() => lowerRecursion({ funcs, vars: [], structs: [] })).toThrow(/not supported yet/);
  });

  it('takes a name that no declaration of the module uses', () => {
    const funcs = [fn('_rs_run', ret(call('_rs_run', n)))];
    const out = lowerRecursion({ funcs, vars: [], structs: [] });
    expect(out.funcs.map((f) => f.name)).toEqual(['_rs_run', '_rs_run1']);
  });

  it('keeps an array in a frame as the field of a struct, one struct for each array type', () => {
    const pair: ShaderType = { kind: 'array', elem: u32T, size: 2 };
    const triple: ShaderType = { kind: 'array', elem: u32T, size: 3 };
    const holder = (name: string, type: ShaderType): FuncDecl => ({
      ...fn(name, ret(call(name, { op: 'param', type, name: 'b' }))),
      params: [{ name: 'b', type }],
    });
    const funcs = [holder('f', pair), holder('g', pair), holder('h', triple)];
    const out = lowerRecursion({ funcs, vars: [], structs: [] });
    expect(out.structs).toEqual([
      { name: '_rs_box_array_u32_2', fields: [{ name: 'v', type: pair }] },
      { name: '_rs_box_array_u32_3', fields: [{ name: 'v', type: triple }] },
    ]);
    const held = out.vars.map((v) => (v.type.kind === 'array' ? v.type.elem.kind : v.type.kind));
    expect(held).not.toContain('array');
    expect(held.filter((k) => k === 'struct')).toHaveLength(3);
  });
});
