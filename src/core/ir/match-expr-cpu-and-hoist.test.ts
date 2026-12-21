import { describe, it, expect } from 'bun:test';
import { matchExpr, i32, u32, vec4, type Node } from './node.js';
import type { Expr, Stmt } from './nodes.js';
import { i32T, u32T, vec4fT } from './types.js';
import { lowerModule } from '../passes/match-lower.js';
import { compileModule } from '../oracle.js';
import {
  scrutU32,
  returnStmt,
  moduleFromBody,
  replaceScrutinee,
  countMatchExprs,
  MockNodeFromExpr,
} from '../testing/match-expr-fixtures.js';

describe('matchExpr — CPU eval round-trip', () => {
  it('picks matched case', () => {
    const e = matchExpr(
      u32(0) as Node<'u32'>,
      [
        [0, i32(10)],
        [1, i32(20)],
        [2, i32(30)],
      ],
      i32(99),
    );
    const mod = moduleFromBody('pick', u32T, i32T, [
      { s: 'return', expr: replaceScrutinee(e.expr, scrutU32) },
    ]);
    const cpu = compileModule(mod);
    expect(cpu.fns['pick']!(1)).toBe(20);
    expect(cpu.fns['pick']!(2)).toBe(30);
  });

  it('falls back to default when no case matches', () => {
    const e = matchExpr(
      u32(0) as Node<'u32'>,
      [
        [0, i32(10)],
        [1, i32(20)],
      ],
      i32(99),
    );
    const mod = moduleFromBody('dflt', u32T, i32T, [
      { s: 'return', expr: replaceScrutinee(e.expr, scrutU32) },
    ]);
    const cpu = compileModule(mod);
    expect(cpu.fns['dflt']!(7)).toBe(99);
  });

  it('cpu vec4 default + matched case', () => {
    const e = matchExpr(
      u32(0) as Node<'u32'>,
      [
        [0, vec4(1, 0, 0, 1)],
        [1, vec4(0, 1, 0, 1)],
      ],
      vec4(0.5, 0.5, 0.5, 1),
    );
    const mod = moduleFromBody('color', u32T, vec4fT, [
      { s: 'return', expr: replaceScrutinee(e.expr, scrutU32) },
    ]);
    const cpu = compileModule(mod);
    expect(cpu.fns['color']!(0)).toEqual([1, 0, 0, 1]);
    expect(cpu.fns['color']!(2)).toEqual([0.5, 0.5, 0.5, 1]);
  });
});

describe('matchExpr — walk semantics (hoist scope)', () => {
  it('matchExpr inside a Stmt.for body → hoist scoped to the loop body, NOT outside', () => {
    const e = matchExpr(u32(0) as Node<'u32'>, [[0, i32(10)]], i32(99));
    const iVar: Stmt = {
      s: 'var',
      name: 'i',
      type: u32T,
      init: { op: 'lit', type: u32T, value: 0 },
    };
    const cond: Expr = {
      op: 'compare',
      type: { kind: 'scalar', scalar: 'bool' },
      cop: '<',
      a: { op: 'varref', type: u32T, name: 'i' },
      b: { op: 'lit', type: u32T, value: 4 },
    };
    const update: Stmt = {
      s: 'assign',
      target: { op: 'varref', type: u32T, name: 'i' },
      expr: {
        op: 'binop',
        type: u32T,
        bop: '+',
        a: { op: 'varref', type: u32T, name: 'i' },
        b: { op: 'lit', type: u32T, value: 1 },
      },
    };
    const forStmt: Stmt = {
      s: 'for',
      init: iVar,
      cond,
      update,
      body: [returnStmt(replaceScrutinee(e.expr, scrutU32))],
    };
    const mod = moduleFromBody('t_for', u32T, i32T, [forStmt, returnStmt(i32(0).expr)]);
    const lowered = lowerModule(mod);
    const fnBody = lowered.funcs[0]!.body;
    expect(fnBody.length).toBe(2);
    expect(fnBody[0]!.s).toBe('for');
    expect(fnBody[1]!.s).toBe('return');
    if (fnBody[0]!.s === 'for') {
      const inner = fnBody[0]!.body;
      expect(inner.length).toBe(3);
      expect(inner[0]!.s).toBe('var');
      expect(inner[1]!.s).toBe('switch');
      expect(inner[2]!.s).toBe('return');
    }
  });

  it('matchExpr inside Stmt.if arm → hoist scoped to that arm, NOT outside', () => {
    const e = matchExpr(u32(0) as Node<'u32'>, [[0, i32(10)]], i32(99));
    const ifStmt: Stmt = {
      s: 'if',
      arms: [
        {
          cond: { op: 'lit', type: { kind: 'scalar', scalar: 'bool' }, value: true },
          body: [returnStmt(replaceScrutinee(e.expr, scrutU32))],
        },
      ],
    };
    const mod = moduleFromBody('t_if', u32T, i32T, [ifStmt, returnStmt(i32(0).expr)]);
    const lowered = lowerModule(mod);
    const fnBody = lowered.funcs[0]!.body;
    expect(fnBody.length).toBe(2);
    expect(fnBody[0]!.s).toBe('if');
    if (fnBody[0]!.s === 'if') {
      const armBody = fnBody[0]!.arms[0]!.body;
      expect(armBody.length).toBe(3);
      expect(armBody[0]!.s).toBe('var');
      expect(armBody[1]!.s).toBe('switch');
      expect(armBody[2]!.s).toBe('return');
    }
  });

  it('nested matchExpr depth-2 → deepest lowered first, outer references first slot', () => {
    const inner = matchExpr(u32(0) as Node<'u32'>, [[10, i32(100)]], i32(999));
    const outer = matchExpr(
      u32(0) as Node<'u32'>,
      [[0, new MockNodeFromExpr<'i32'>(inner.expr, i32T).asNode()]],
      i32(99),
    );
    const mod = moduleFromBody('t_nested', u32T, i32T, [
      returnStmt(replaceScrutinee(outer.expr, scrutU32)),
    ]);
    const lowered = lowerModule(mod);
    const body = lowered.funcs[0]!.body;
    expect(body.length).toBe(5);
    expect(body[0]!.s).toBe('var');
    expect(body[1]!.s).toBe('switch');
    expect(body[2]!.s).toBe('var');
    expect(body[3]!.s).toBe('switch');
    expect(body[4]!.s).toBe('return');
    if (body[0]!.s === 'var') expect(body[0]!.name).toBe('_mr_0');
    if (body[2]!.s === 'var') expect(body[2]!.name).toBe('_mr_1');
    if (body[3]!.s === 'switch') {
      const innerCaseAssign = body[3]!.cases[0]!.body[0]!;
      expect(innerCaseAssign.s).toBe('assign');
      if (innerCaseAssign.s === 'assign') {
        expect((innerCaseAssign.expr as { op: string; name?: string }).op).toBe('varref');
        expect((innerCaseAssign.expr as { name?: string }).name).toBe('_mr_0');
      }
    }
  });
});

describe('matchExpr — lowering invariants', () => {
  it('lowerModule leaves no matchExpr Expr anywhere in the rewritten fn bodies', () => {
    const inner = matchExpr(u32(0) as Node<'u32'>, [[10, i32(100)]], i32(999));
    const outer = matchExpr(
      u32(0) as Node<'u32'>,
      [[0, new MockNodeFromExpr<'i32'>(inner.expr, i32T).asNode()]],
      i32(99),
    );
    const mod = moduleFromBody('t_invariant', u32T, i32T, [
      returnStmt(replaceScrutinee(outer.expr, scrutU32)),
    ]);
    const lowered = lowerModule(mod);
    expect(countMatchExprs(lowered)).toBe(0);
  });
});
