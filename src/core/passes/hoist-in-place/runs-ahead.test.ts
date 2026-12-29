import { describe, expect, it } from 'bun:test';
import type { Expr, FuncDecl, ModuleDecl } from '../../ir/nodes.js';
import { f32T } from '../../ir/types.js';
import { conditionalRules } from '../select-composite.js';
import { runsAhead } from './runs-ahead.js';

const x: Expr = { op: 'param', type: f32T, name: 'x' };
const call = (fn: string): Expr => ({ op: 'call', type: f32T, fn, args: [x] });
const n: Expr = { op: 'varref', type: f32T, name: 'n' };

const fn = (name: string, body: FuncDecl['body']): FuncDecl => ({
  name,
  params: [{ name: 'x', type: f32T }],
  ret: f32T,
  body,
});

const rules = conditionalRules({
  consts: [],
  structs: [],
  bindings: [],
  vars: [{ name: 'n', type: f32T, space: 'private' }],
  funcs: [
    fn('slope', [{ s: 'return', expr: call('dpdx') }]),
    fn('slopeOrGone', [{ s: 'discard' }, { s: 'return', expr: call('dpdx') }]),
    fn('gone', [{ s: 'discard' }, { s: 'return', expr: x }]),
    fn('writes', [
      { s: 'assign', target: n, expr: x },
      { s: 'return', expr: call('dpdx') },
    ]),
    fn('loads', [{ s: 'return', expr: call('atomicLoad') }]),
    fn('plain', [{ s: 'return', expr: x }]),
  ],
} as unknown as ModuleDecl);

const ahead = (name: string, isTooDeep = false): boolean => runsAhead(call(name), rules, isTooDeep);

describe('an arm that runs ahead of its switch (Rule 8.5)', () => {
  it('is one that reaches a collective operation, also where it can discard', () => {
    expect(ahead('dpdx')).toBe(true);
    expect(ahead('slope')).toBe(true);
    expect(ahead('slopeOrGone')).toBe(true);
  });

  it('is no arm that changes a variable or only discards', () => {
    expect(ahead('writes')).toBe(false);
    expect(ahead('gone', true)).toBe(false);
  });

  it('is one that calls workgroupUniformLoad, and none that only loads an atomic', () => {
    expect(ahead('workgroupUniformLoad')).toBe(true);
    expect(ahead('atomicLoad')).toBe(false);
    expect(ahead('loads')).toBe(false);
  });

  it('is a plain arm only where the nest is too deep', () => {
    expect(ahead('plain')).toBe(false);
    expect(ahead('plain', true)).toBe(true);
  });
});
