import { describe, expect, it } from 'bun:test';
import { emitGlslModule } from './glsl.js';
import { keepBranches } from '../testing/keep-branches.js';
import { keepHelpers } from '../testing/keep-helpers.js';
import { keepVars } from '../testing/keep-vars.js';
import { boolT, f32T } from '../ir/index.js';
import type { Expr, ModuleDecl, Stmt } from '../ir/index.js';

const c: Expr = { op: 'varref', type: boolT, name: 'c' };
const a: Expr = { op: 'varref', type: f32T, name: 'a' };
const r: Expr = { op: 'varref', type: f32T, name: 'r' };
const t: Expr = { op: 'varref', type: f32T, name: 't' };
const lit = (value: number): Expr => ({ op: 'lit', type: f32T, value });
const plus = (x: Expr, y: Expr): Expr => ({ op: 'binop', type: f32T, bop: '+', a: x, b: y });
const set = (e: Expr): Stmt => ({ s: 'assign', target: r, expr: e });
const declare: Stmt = { s: 'var', name: 'r', type: f32T };
const giveBack: Stmt = { s: 'return', expr: r };
const when = (arms: Stmt[], elseBody?: Stmt[]): Stmt => ({
  s: 'if',
  arms: [{ cond: c, body: arms }],
  ...(elseBody === undefined ? {} : { elseBody }),
});

const helperText = (body: Stmt[]): string => {
  const m: ModuleDecl = {
    consts: [],
    structs: [],
    bindings: [],
    funcs: [
      {
        name: 'h',
        params: [
          { name: 'c', type: boolT },
          { name: 'a', type: f32T },
        ],
        ret: f32T,
        body,
      },
    ],
  };
  return keepBranches(keepVars(keepHelpers(() => emitGlslModule(m))))();
};
const bare = (body: Stmt[]): boolean => {
  const text = helperText(body);
  expect(text).toMatch(/float r( = 0\.0)?;/u);
  return text.includes('float r;');
};

describe('a local with no initializer starts at its zero, except where a write comes first', () => {
  it('leaves a local bare when an if and an else both write it before any read', () => {
    expect(bare([declare, when([set(a)], [set(lit(2))]), giveBack])).toBe(true);
  });
  it('zeroes it when there is no else', () => {
    expect(bare([declare, when([set(a)]), giveBack])).toBe(false);
  });
  it('zeroes it when the else does not write it', () => {
    const other: Stmt = { s: 'let', name: 't', expr: a };
    expect(bare([declare, when([set(a)], [other, set(a)]), giveBack])).toBe(true);
    const noWrite: Stmt = { s: 'return', expr: lit(1) };
    expect(bare([declare, when([set(a)], [noWrite]), giveBack])).toBe(false);
  });
  it('zeroes it when a condition reads it', () => {
    const cond: Expr = { op: 'compare', type: boolT, cop: '>', a: r, b: lit(0) };
    const body: Stmt = { s: 'if', arms: [{ cond, body: [set(a)] }], elseBody: [set(lit(2))] };
    expect(bare([declare, body, giveBack])).toBe(false);
  });
  it('zeroes it when an arm reads it before it writes', () => {
    const read: Stmt = { s: 'let', name: 't', expr: r };
    const use = set(plus(t, a));
    expect(bare([declare, when([read, use], [set(lit(2))]), giveBack])).toBe(false);
    expect(bare([declare, when([set(a)], [read, set(plus(t, a))]), giveBack])).toBe(false);
  });
  it('zeroes it when the write reads it', () => {
    expect(bare([declare, when([set(plus(r, a))], [set(lit(2))]), giveBack])).toBe(false);
  });
  it('finds the declaration inside the arm and the else of an enclosing if', () => {
    const inner = [declare, when([set(a)], [set(lit(2))]), giveBack];
    const early: Stmt = { s: 'return', expr: lit(0) };
    expect(bare([when(inner), early])).toBe(true);
    expect(bare([when([{ s: 'return', expr: a }], inner), early])).toBe(true);
  });
  it('finds the declaration inside a switch case and its default', () => {
    const scrut: Expr = { op: 'lit', type: { kind: 'scalar', scalar: 'i32' }, value: 1 };
    const body = [declare, when([set(a)], [set(lit(2))]), giveBack];
    const inCase: Stmt = { s: 'switch', scrut, cases: [{ values: [1], body }], defaultBody: [] };
    const inDefault: Stmt = { s: 'switch', scrut, cases: [], defaultBody: body };
    const done: Stmt = { s: 'return', expr: lit(0) };
    expect(bare([inCase, done])).toBe(true);
    expect(bare([inDefault, done])).toBe(true);
  });
});
