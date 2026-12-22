import { describe, expect, it } from 'bun:test';
import { f32T, type Expr, type Stmt } from '../../../ir/index.js';
import { collectMutatedRoots } from './roots.js';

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
    );
    expect([...out]).toEqual(['xs']);
  });

  it('counts a write through an externref, a host-bound global', () => {
    const out = new Set<string>();
    collectMutatedRoots([write({ op: 'externref', type: f32T, name: 'host' })], out);
    expect([...out]).toEqual(['host']);
  });
});
