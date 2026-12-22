import { describe, it, expect } from 'bun:test';
import { f32T, structT } from 'typeshade/core/ir';
import type { Expr, FuncDecl, ModuleDecl, Stmt } from 'typeshade';
import { hoistDiscardingCtorArgs, transitivelyDiscardingFns } from './glsl-legalize.js';

// Why: the optimizer's `dce-fns` deletes these shapes (mutual recursion, an unresolvable
// callee, an uncalled discarding fn) before an emit reaches the analysis, so the modules
// are built by hand.
describe('glsl-legalize — transitivelyDiscardingFns over hand-built call graphs', () => {
  const noArgCall = (fnName: string): Expr => ({ op: 'call', type: f32T, fn: fnName, args: [] });
  const zero: Expr = { op: 'lit', type: f32T, value: 0 };
  const irFn = (name: string, body: readonly Stmt[]): FuncDecl => ({
    name,
    params: [],
    ret: f32T,
    body,
  });
  const irMod = (...funcs: FuncDecl[]): ModuleDecl => ({
    consts: [],
    structs: [],
    bindings: [],
    funcs,
  });

  it('admits BOTH sides of a mutual recursion when one of them discards', () => {
    const m = irMod(
      irFn('m_a', [{ s: 'return', expr: noArgCall('m_b') }]),
      irFn('m_b', [{ s: 'discard' }, { s: 'return', expr: noArgCall('m_a') }]),
    );
    expect([...transitivelyDiscardingFns(m)].sort()).toEqual(['m_a', 'm_b']);
  });

  it('admits every link of a 3-level wrapper chain', () => {
    const m = irMod(
      irFn('w_d', [{ s: 'discard' }, { s: 'return', expr: zero }]),
      irFn('w_1', [{ s: 'return', expr: noArgCall('w_d') }]),
      irFn('w_2', [{ s: 'return', expr: noArgCall('w_1') }]),
      irFn('w_3', [{ s: 'return', expr: noArgCall('w_2') }]),
    );
    expect([...transitivelyDiscardingFns(m)].sort()).toEqual(['w_1', 'w_2', 'w_3', 'w_d']);
  });

  it('does NOT admit a callee that is no module function (intrinsic / extern / df64)', () => {
    const m = irMod(
      irFn('i_d', [{ s: 'discard' }, { s: 'return', expr: zero }]),
      irFn('i_user', [{ s: 'return', expr: noArgCall('sqrt') }]),
    );
    expect([...transitivelyDiscardingFns(m)]).toEqual(['i_d']);
  });

  it('leaves a ctor argument built only from such calls untouched', () => {
    const S = structT('SI');
    const m = irMod(irFn('i_d', [{ s: 'discard' }, { s: 'return', expr: zero }]), {
      name: 'i_mk',
      params: [],
      ret: S,
      body: [
        {
          s: 'return',
          expr: { op: 'construct', type: S, args: [noArgCall('sqrt')] },
        },
      ],
    });
    expect(transitivelyDiscardingFns(m).size).toBe(1);
    expect(hoistDiscardingCtorArgs(m).funcs.find((f) => f.name === 'i_mk')!.body).toEqual(
      m.funcs.find((f) => f.name === 'i_mk')!.body,
    );
  });

  it('admits an UNCALLED discarding fn, and still hoists nothing in its non-callers', () => {
    const S = structT('SU');
    const m = irMod(
      irFn('orphan_d', [{ s: 'discard' }, { s: 'return', expr: zero }]),
      irFn('plain', [{ s: 'return', expr: zero }]),
      {
        name: 'u_mk',
        params: [],
        ret: S,
        body: [{ s: 'return', expr: { op: 'construct', type: S, args: [noArgCall('plain')] } }],
      },
    );
    expect([...transitivelyDiscardingFns(m)]).toEqual(['orphan_d']);
    expect(hoistDiscardingCtorArgs(m).funcs.find((f) => f.name === 'u_mk')!.body).toEqual(
      m.funcs.find((f) => f.name === 'u_mk')!.body,
    );
  });

  it('admits only the JOIN caller, never the clean sibling it also calls', () => {
    const m = irMod(
      irFn('j_d', [{ s: 'discard' }, { s: 'return', expr: zero }]),
      irFn('j_clean', [{ s: 'return', expr: zero }]),
      irFn('j_caller', [
        { s: 'let', name: 'a', expr: noArgCall('j_d') },
        { s: 'return', expr: noArgCall('j_clean') },
      ]),
    );
    expect([...transitivelyDiscardingFns(m)].sort()).toEqual(['j_caller', 'j_d']);
  });
});
