// Verifies: Rule 8.4 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import type { Expr, FuncDecl } from '../ir/index.js';
import { u32T } from '../ir/types.js';
import { lowerRecursion, RecursionRefusal } from './recursion.js';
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
});
