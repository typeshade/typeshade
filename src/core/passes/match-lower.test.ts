import { describe, expect, it } from 'bun:test';
import { emitModule } from '../backends/wgsl.js';
import { i32, matchExpr, u32, type Node } from '../ir/node.js';
import type { Expr, ModuleDecl, Stmt } from '../ir/nodes.js';
import { i32T, u32T } from '../ir/types.js';
import {
  moduleFromBody,
  replaceScrutinee,
  scrutU32,
  countMatchExprs,
} from '../testing/match-expr-fixtures.js';
import { lowerModule } from './match-lower.js';

const picked = (): Expr =>
  replaceScrutinee(
    matchExpr(
      u32(0) as Node<'u32'>,
      [
        [0, i32(10)],
        [1, i32(20)],
      ],
      i32(99),
    ).expr,
    scrutU32,
  );

const counter = (name: string): Expr => ({ op: 'varref', type: i32T, name });
const HEADER_REFUSAL =
  'typeshade: matchExpr in a for-loop header (init/cond/update) is not lowerable — hoisting evaluates it once instead of per-iteration. Compute it into a var inside the loop body (or before the loop if truly invariant).';

const loopWithUpdate = (update: Stmt): ModuleDecl =>
  moduleFromBody('f', u32T, i32T, [
    { s: 'var', name: 'i', type: i32T, init: { op: 'lit', type: i32T, value: 0 } },
    {
      s: 'for',
      init: { s: 'var', name: 'k', type: i32T, init: { op: 'lit', type: i32T, value: 0 } },
      cond: {
        op: 'compare',
        type: { kind: 'scalar', scalar: 'bool' },
        cop: '<',
        a: counter('k'),
        b: { op: 'lit', type: i32T, value: 3 },
      },
      update,
      body: [],
    },
    { s: 'return', expr: counter('i') },
  ]);

describe('lowerModule for-loop header guard', () => {
  it('refuses a matchExpr in a plain assign update', () => {
    const m = loopWithUpdate({ s: 'assign', target: counter('k'), expr: picked() });
    expect(() => lowerModule(m)).toThrow(HEADER_REFUSAL);
  });

  it('refuses a matchExpr in a compound assign update', () => {
    const m = loopWithUpdate({ s: 'assignOp', target: counter('k'), bop: '+', expr: picked() });
    expect(() => lowerModule(m)).toThrow(HEADER_REFUSAL);
  });

  it('refuses one in a loop inside another statement', () => {
    const m = loopWithUpdate({ s: 'assign', target: counter('k'), expr: picked() });
    const yes: Expr = { op: 'lit', type: { kind: 'scalar', scalar: 'bool' }, value: true };
    const body: Stmt[] = [{ s: 'if', arms: [{ cond: yes, body: m.funcs[0]!.body }] }];
    const nested = { ...m, funcs: [{ ...m.funcs[0]!, body }] };
    expect(() => lowerModule(nested)).toThrow(HEADER_REFUSAL);
  });
});

describe('lowerModule slot names', () => {
  const body = (): Stmt[] => [{ s: 'return', expr: picked() }];

  it('keeps _mr_0 where nothing collides', () => {
    const lowered = lowerModule(moduleFromBody('f', u32T, i32T, body()));
    expect(countMatchExprs(lowered)).toBe(0);
    const wgsl = emitModule(lowered);
    expect(wgsl).toContain('var _mr_0: i32;');
  });

  it('skips a module variable named like the slot', () => {
    const m: ModuleDecl = {
      ...moduleFromBody('f', u32T, i32T, [
        {
          s: 'return',
          expr: { op: 'binop', type: i32T, bop: '+', a: picked(), b: counter('_mr_0') },
        },
      ]),
      vars: [{ name: '_mr_0', space: 'private', type: i32T }],
    };
    const wgsl = emitModule(lowerModule(m));
    expect(wgsl).toContain('var<private> _mr_0: i32;');
    expect(wgsl).not.toContain('var _mr_0: i32;');
    expect(wgsl).toContain('var _mr_1: i32;');
    expect(wgsl).toContain('+ _mr_0)');
  });

  it('skips a local of the function named like the slot', () => {
    const m = moduleFromBody('f', u32T, i32T, [
      { s: 'var', name: '_mr_0', type: i32T, init: { op: 'lit', type: i32T, value: 7 } },
      {
        s: 'return',
        expr: { op: 'binop', type: i32T, bop: '+', a: picked(), b: counter('_mr_0') },
      },
    ]);
    const wgsl = emitModule(lowerModule(m));
    expect(wgsl).toContain('var _mr_0: i32 = 7;');
    expect(wgsl).toContain('var _mr_1: i32;');
  });
});
