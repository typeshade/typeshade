import { describe, expect, it } from 'bun:test';
import {
  f32T,
  voidT,
  type Expr,
  type FuncDecl,
  type ModuleDecl,
  type Stmt,
} from '../../../ir/index.js';
import { fnWrites, type FnWrites } from '../../effects.js';
import { collectMutatedRoots, localsWrittenIn } from './roots.js';

const NO_CALLS: FnWrites = new Map();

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
