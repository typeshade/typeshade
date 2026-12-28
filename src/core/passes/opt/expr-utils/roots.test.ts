import { describe, expect, it } from 'bun:test';
import {
  f32T,
  voidT,
  type Expr,
  type FuncDecl,
  type ModuleDecl,
  type Stmt,
} from '../../../ir/index.js';
import { SYNC_WRITE, fnWrites, type FnWrites } from '../../effects.js';
import { NO_HOST_CALLERS } from '../../host-calls.js';
import { collectMutatedRoots, localsWrittenIn } from './roots.js';

const NO_CALLS: FnWrites = Object.assign(new Map(), { hostCallers: NO_HOST_CALLERS });

const write = (target: Expr): Stmt => ({
  s: 'assign',
  target,
  expr: { op: 'lit', type: f32T, value: 1 },
});

describe('collectMutatedRoots', () => {
  it('counts a write through a constref, as the front end spells a binding read', () => {
    const out = new Set<string>();
    collectMutatedRoots(
      [
        write({
          op: 'member',
          type: f32T,
          field: 'b',
          base: { op: 'constref', type: f32T, name: 'ps' },
        }),
      ],
      out,
      NO_CALLS,
    );
    expect([...out]).toEqual(['ps']);
  });

  it('counts a write through a parameter, which a program may assign to', () => {
    const out = new Set<string>();
    collectMutatedRoots(
      [
        write({
          op: 'index',
          type: f32T,
          base: { op: 'param', type: f32T, name: 'xs' },
          idx: { op: 'lit', type: f32T, value: 0 },
        }),
      ],
      out,
      NO_CALLS,
    );
    expect([...out]).toEqual(['xs']);
  });

  it('counts a write through an externref, a host-bound global', () => {
    const out = new Set<string>();
    collectMutatedRoots([write({ op: 'externref', type: f32T, name: 'host' })], out, NO_CALLS);
    expect([...out]).toEqual(['host']);
  });

  describe('what a call writes', () => {
    const call = (fn: string, args: Expr[] = []): Expr => ({ op: 'call', type: voidT, fn, args });
    const f32Var = (name: string): Expr => ({ op: 'varref', type: f32T, name });
    const bump = {
      name: 'bump',
      params: [{ name: 'p', type: f32T, mode: 'inout' as const }],
      ret: voidT,
      body: [write({ op: 'param', type: f32T, name: 'p' }), write(f32Var('g'))],
    };
    const sync = {
      name: 'sync',
      params: [],
      ret: voidT,
      body: [{ s: 'call' as const, expr: call('workgroupBarrier') }],
    };
    const m: ModuleDecl = {
      consts: [],
      structs: [],
      bindings: [
        { name: 'rw', group: 0, binding: 0, type: f32T, space: 'storage', access: 'read_write' },
        { name: 'ro', group: 0, binding: 1, type: f32T, space: 'storage', access: 'read' },
      ],
      vars: [
        { name: 'g', type: f32T, space: 'private' },
        { name: 'w', type: f32T, space: 'workgroup' },
      ],
      funcs: [bump, sync],
    };
    const mutatedBy = (...body: Stmt[]): string[] => {
      const out = new Set<string>();
      collectMutatedRoots(body, out, fnWrites(m));
      return [...out].sort();
    };

    it('counts the argument that the callee writes through, and the module variable it writes', () => {
      expect(mutatedBy({ s: 'let', name: 'z', expr: call('bump', [f32Var('q')]) })).toEqual([
        'g',
        'q',
      ]);
    });

    it('counts the memory that other invocations share across a barrier, called or direct', () => {
      expect(mutatedBy({ s: 'call', expr: call('sync') })).toEqual([SYNC_WRITE, 'rw', 'w']);
      expect(mutatedBy({ s: 'call', expr: call('storageBarrier') })).toEqual(['rw', 'w']);
    });
  });
});

describe('a call that takes a name by reference', () => {
  const reader: FuncDecl = {
    name: 'look',
    params: [{ name: 'p', type: f32T, mode: 'inout' }],
    ret: voidT,
    body: [],
  };
  const call: Stmt = {
    s: 'call',
    expr: {
      op: 'call',
      type: voidT,
      fn: 'look',
      args: [{ op: 'varref', type: f32T, name: 'v' }],
      declRef: reader,
    },
  };

  it('counts the name although the callee writes nothing, since a target takes its address', () => {
    const m: ModuleDecl = { consts: [], structs: [], bindings: [], funcs: [reader] };
    const out = new Set<string>();
    collectMutatedRoots([call], out, fnWrites(m));
    expect([...out]).toEqual(['v']);
  });

  it('counts it from the declaration on the call when no module is at hand', () => {
    expect([...localsWrittenIn([call])]).toEqual(['v']);
  });
});
