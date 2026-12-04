import { describe, expect, it } from 'vitest';
import type { ConstDecl, Expr, FuncDecl, ModuleVarDecl, Stmt } from '../../../core/ir/nodes.js';
import { arrayT, f32T, i32T, u32T, vec4fT } from '../../../core/ir/types.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { assertNoLargeZero, whereLargeZeroStands } from './guard.js';
import { isLargeZero, zeroArrayOf } from './marker.js';
import { settleLargeZeros } from './settle.js';

const zero: Expr = { op: 'lit', type: f32T, value: 0 };
const rowType = arrayT(f32T, 1000);
const gridType = arrayT(rowType, 1000);
const row = zeroArrayOf(rowType, zero);
const grid = zeroArrayOf(gridType, row);
const wide = zeroArrayOf(arrayT(vec4fT, 20000), {
  op: 'construct',
  type: vec4fT,
  args: [zero, zero, zero, zero],
});
const at = (base: Expr, i: number): Expr => ({
  op: 'index',
  type: rowType,
  base,
  idx: { op: 'lit', type: i32T, value: i },
});

const funcOf = (...body: Stmt[]): FuncDecl => ({ name: 'f', params: [], ret: f32T, body });

const standsIn = (f: FuncDecl): boolean => {
  let found = false;
  f.body.forEach((s) => eachStmtExpr(s, (e) => eachExpr(e, (x) => (found ||= isLargeZero(x)))));
  return found;
};

const settle = (
  f: FuncDecl,
  consts: ConstDecl[] = [],
  vars: ModuleVarDecl[] = [],
): { func: FuncDecl; consts: ConstDecl[]; vars: ModuleVarDecl[] } => {
  const funcs = [f];
  const settled = settleLargeZeros(funcs, consts, vars);
  return { func: funcs[0]!, consts, vars: settled };
};

describe('a marker is settled wherever a statement of a function holds an expression', () => {
  it('turns `let a = marker` into one list of references to one list of literals', () => {
    const { func } = settle(funcOf({ s: 'let', name: 'a', expr: grid }));
    const [inner, outer] = func.body;
    expect(inner).toMatchObject({ s: 'let', expr: { op: 'construct', args: { length: 1000 } } });
    expect(outer).toMatchObject({ s: 'let', name: 'a', expr: { op: 'construct' } });
    expect(standsIn(func)).toBe(false);
  });

  it('binds a marker that stands twice in a statement once', () => {
    const call: Expr = { op: 'call', type: f32T, fn: 'g', args: [grid, grid] };
    const { func } = settle(funcOf({ s: 'call', expr: call }));
    expect(func.body.filter((s) => s.s === 'let')).toHaveLength(2);
    expect(standsIn(func)).toBe(false);
  });

  it('settles the init, the condition and the update of a for header', () => {
    const i: Expr = { op: 'varref', type: u32T, name: 'i' };
    const head = (e: Expr): Expr => ({
      op: 'index',
      type: f32T,
      base: at(e, 1),
      idx: { op: 'lit', type: i32T, value: 2 },
    });
    const loop: Stmt = {
      s: 'for',
      init: { s: 'var', name: 'i', type: u32T, init: { op: 'lit', type: u32T, value: 0 } },
      cond: {
        op: 'compare',
        type: { kind: 'scalar', scalar: 'bool' },
        cop: '<',
        a: head(grid),
        b: head(grid),
      },
      update: {
        s: 'assign',
        target: i,
        expr: { op: 'call', type: u32T, fn: 'u32', args: [head(grid)] },
      },
      body: [],
    };
    const { func } = settle(funcOf(loop));
    expect(func.body.at(-1)?.s).toBe('for');
    expect(standsIn(func)).toBe(false);
  });

  it('settles an if condition, a switch scrutinee, a return and a nested body', () => {
    const scalar = (e: Expr): Expr => ({
      op: 'index',
      type: f32T,
      base: at(e, 1),
      idx: { op: 'lit', type: i32T, value: 2 },
    });
    const body: Stmt[] = [
      {
        s: 'if',
        arms: [
          {
            cond: {
              op: 'compare',
              type: { kind: 'scalar', scalar: 'bool' },
              cop: '<',
              a: scalar(grid),
              b: zero,
            },
            body: [{ s: 'let', name: 'b', expr: grid }],
          },
        ],
        elseBody: [{ s: 'return', expr: scalar(grid) }],
      },
      {
        s: 'switch',
        scrut: { op: 'lit', type: i32T, value: 1 },
        cases: [{ values: [1], body: [{ s: 'let', name: 'c', expr: grid }] }],
        defaultBody: [{ s: 'let', name: 'd', expr: wide }],
      },
    ];
    expect(standsIn(settle(funcOf(...body)).func)).toBe(false);
  });

  it('writes the marker out in a function that holds raw text, which may use any name', () => {
    const raw: Stmt = { s: 'raw', wgsl: 'z = 1.0;' };
    const { func } = settle(funcOf(raw, { s: 'let', name: 'a', expr: grid }));
    expect(func.body).toHaveLength(2);
    expect(standsIn(func)).toBe(false);
  });

  it('writes the marker out in a function that a loop calls', () => {
    const call: Stmt = { s: 'let', name: 'v', expr: { op: 'call', type: f32T, fn: 'g', args: [] } };
    const i: Expr = { op: 'varref', type: u32T, name: 'i' };
    const loop: Stmt = {
      s: 'for',
      init: { s: 'var', name: 'i', type: u32T, init: { op: 'lit', type: u32T, value: 0 } },
      cond: { op: 'compare', type: { kind: 'scalar', scalar: 'bool' }, cop: '<', a: i, b: i },
      update: { s: 'assign', target: i, expr: i },
      body: [call],
    };
    const callee: FuncDecl = { ...funcOf({ s: 'let', name: 'a', expr: grid }), name: 'g' };
    const funcs = [funcOf(loop), callee];
    settleLargeZeros(funcs, [], []);
    expect(funcs[1]!.body).toHaveLength(1);
    expect(standsIn(funcs[1]!)).toBe(false);
  });

  it('keeps the identity of a function that holds no marker', () => {
    const plain = funcOf({ s: 'let', name: 'a', expr: zero });
    expect(settle(plain).func).toBe(plain);
  });

  it('gives a binding a name that no other name of the function has', () => {
    const taken: Stmt = { s: 'let', name: 'z', expr: zero };
    const { func } = settle(funcOf(taken, { s: 'let', name: 'a', expr: grid }));
    const names = func.body.flatMap((s) => (s.s === 'let' ? [s.name] : []));
    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain('z');
  });

  it('writes a marker past the limit out as the list when no loop can take it', () => {
    const huge = zeroArrayOf(arrayT(f32T, 1_000_000), zero);
    const { func } = settle(funcOf({ s: 'let', name: 'a', expr: huge }));
    expect(func.body[0]).toMatchObject({ expr: { op: 'construct', args: { length: 1_000_000 } } });
  });
});

describe('a marker of a module declaration is settled', () => {
  it('drops the initializer of a module variable that holds a marker', () => {
    const v: ModuleVarDecl = { name: 'Z', space: 'private', type: gridType, init: grid };
    const { vars } = settle(funcOf(), [], [v]);
    expect(vars[0]).toEqual({ name: 'Z', space: 'private', type: gridType });
  });

  it('writes the marker of a module const out as the list', () => {
    const c: ConstDecl = { name: 'Z', type: wide.type, wgslValue: 0, cpuValue: 0, valueExpr: wide };
    const { consts } = settle(funcOf(), [c]);
    expect(consts[0]!.valueExpr).toMatchObject({ op: 'construct', args: { length: 20000 } });
  });

  it('writes a marker nested in the initializer of a module variable out as the list', () => {
    const init: Expr = { op: 'construct', type: arrayT(wide.type, 1), args: [wide] };
    const v: ModuleVarDecl = { name: 'Z', space: 'private', type: init.type, init };
    const { vars } = settle(funcOf(), [], [v]);
    expect(whereLargeZeroStands({ funcs: [], consts: [], vars })).toBeUndefined();
  });
});

describe('a marker that reaches a backend is an internal error', () => {
  const parts = { funcs: [] as FuncDecl[], consts: [] as ConstDecl[], vars: [] as ModuleVarDecl[] };

  it('names the function that holds an unsettled marker', () => {
    const f = funcOf({ s: 'let', name: 'a', expr: grid });
    expect(() => assertNoLargeZero({ ...parts, funcs: [f] })).toThrow(
      /Internal error: .* unsettled in function "f"/,
    );
  });

  it('names the module const and the module variable that hold one', () => {
    const c: ConstDecl = { name: 'K', type: wide.type, wgslValue: 0, cpuValue: 0, valueExpr: wide };
    const v: ModuleVarDecl = { name: 'V', space: 'private', type: wide.type, init: wide };
    expect(() => assertNoLargeZero({ ...parts, consts: [c] })).toThrow(/module const "K"/);
    expect(() => assertNoLargeZero({ ...parts, vars: [v] })).toThrow(/module variable "V"/);
  });

  it('passes a module that holds none', () => {
    expect(() => assertNoLargeZero(parts)).not.toThrow();
  });
});
