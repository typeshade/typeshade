import { describe, expect, it } from 'bun:test';
import { boolT, f32T, voidT, type Expr, type Stmt } from '../../../ir/index.js';
import { DISCARD_EFFECT, type FnWrites } from '../../effects.js';
import { NO_HOST_CALLERS } from '../../host-calls.js';
import { keyOf } from '../expr-utils.js';
import { lateGroups, type Site } from './late.js';

const x: Expr = { op: 'param', type: f32T, name: 'x' };
const marked: Expr = { op: 'call', type: f32T, fn: 'h', args: [x] };
const discards: Expr = { op: 'call', type: boolT, fn: 'kill', args: [] };
const yes: Expr = { op: 'param', type: boolT, name: 'c' };

const writes: FnWrites = Object.assign(
  new Map([['kill', { outside: new Set([DISCARD_EFFECT]), params: new Set<number>() }]]),
  {
    hostCallers: NO_HOST_CALLERS,
  },
);

const use: Stmt = { s: 'let', name: 'a', expr: marked };
const branch = (cond: Expr, ...body: Stmt[]): Stmt => ({ s: 'if', arms: [{ cond, body }] });
const loop = (init: Stmt, cond: Expr): Stmt => ({
  s: 'for',
  init,
  cond,
  update: { s: 'assign', target: x, expr: x },
  body: [],
});
const noInit: Stmt = { s: 'var', name: 'i', type: f32T };
const jump = (s: 'return' | 'discard' | 'break' | 'continue' | 'raw' | 'placeholder'): Stmt => {
  if (s === 'raw') return { s, wgsl: '' };
  return s === 'placeholder' ? { s, tag: '' } : { s };
};

function shared(block: readonly Stmt[]): number {
  const sites: Site[] = block.map((_, idx) => ({ bp: [], idx }));
  return lateGroups(sites, { key: keyOf(marked), writes, blockAt: () => block }).length;
}

const afterIt = (first: Stmt): number => shared([first, use, use]);

const NONE_BEFORE = 0;

describe('lateGroups: a call that may not run early is shared only where every path runs it', () => {
  it('shares equal calls from the first statement that runs the call', () => {
    expect(shared([use, use])).toBe(1);
    expect(afterIt(branch(yes, use))).toBe(1);
  });

  it.each(['return', 'discard', 'break', 'continue', 'raw', 'placeholder'] as const)(
    'does not reach over a statement that can leave the block by %s',
    (s) => {
      const groups = lateGroups(
        [0, 1, 2].map((idx): Site => ({ bp: [], idx: idx === 0 ? 0 : 2 })),
        {
          key: keyOf(marked),
          writes,
          blockAt: () => [branch(yes, use), branch(yes, jump(s)), use],
        },
      );
      expect(groups.map((g) => g.idx)).toEqual([2]);
    },
  );

  it('takes an if whose every arm runs the call', () => {
    const both: Stmt = { s: 'if', arms: [{ cond: yes, body: [use] }], elseBody: [use] };
    expect(shared([both, use])).toBe(1);
  });

  it('does not take an if whose later condition has an effect, or with no else', () => {
    const chain: Stmt = {
      s: 'if',
      arms: [
        { cond: yes, body: [use] },
        { cond: discards, body: [use] },
      ],
      elseBody: [use],
    };
    expect(shared([chain, branch(yes, use)])).toBe(NONE_BEFORE);
    expect(shared([branch(yes, use), branch(yes, use)])).toBe(NONE_BEFORE);
  });

  it('takes a switch whose every case runs the call, unless its value has an effect', () => {
    const over = (scrut: Expr): Stmt => ({
      s: 'switch',
      scrut,
      cases: [{ values: [0], body: [use] }],
      defaultBody: [use],
    });
    expect(shared([over(x), use])).toBe(1);
    expect(shared([over(discards), use])).toBe(NONE_BEFORE);
    expect(shared([over(discards), branch(yes, use)])).toBe(NONE_BEFORE);
  });

  it('takes a loop condition only when the initializer cannot leave', () => {
    const test: Expr = { op: 'compare', type: boolT, cop: '<', a: marked, b: x };
    expect(shared([loop(noInit, test), branch(yes, use)])).toBe(1);
    const leaving: Stmt = { s: 'var', name: 'i', type: boolT, init: discards };
    expect(shared([loop(leaving, test), branch(yes, use)])).toBe(NONE_BEFORE);
  });

  it('takes a call in the value of a switch and in the initializer of a loop', () => {
    const over: Stmt = { s: 'switch', scrut: marked, cases: [] };
    expect(shared([over, branch(yes, use)])).toBe(1);
    const starts: Stmt = { s: 'var', name: 'i', type: f32T, init: marked };
    expect(shared([loop(starts, yes), branch(yes, use)])).toBe(1);
  });

  it('does not take a condition that also has an effect', () => {
    const both: Expr = { op: 'call', type: boolT, fn: 'kill', args: [marked] };
    expect(shared([branch(both, use), branch(yes, use)])).toBe(NONE_BEFORE);
  });

  it('does not take a statement that also has an effect', () => {
    const beside: Stmt = {
      s: 'call',
      expr: { op: 'call', type: voidT, fn: 'kill', args: [marked] },
    };
    const stored: Stmt = { s: 'var', name: 'a', type: f32T, init: marked };
    expect(shared([stored, use])).toBe(1);
    expect(shared([beside, branch(yes, use)])).toBe(NONE_BEFORE);
  });
});
