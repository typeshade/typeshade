// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'vitest';
import type { ConstDecl, Expr, FuncDecl, ModuleDecl, ShaderType, Stmt } from '../ir/index.js';
import { arrayT, f32T, i32T, matT, u32T, vec2fT } from '../ir/index.js';
import { settleConstExprs } from './const-expr.js';
import { constFold } from './opt/const-fold.js';

const lit = (type: ShaderType, value: number): Expr => ({ op: 'lit', type, value });
const f = (v: number): Expr => lit(f32T, v);
const i = (v: number): Expr => lit(i32T, v);
const u = (v: number): Expr => lit(u32T, v);
const X: Expr = { op: 'param', type: f32T, name: 'x' };
const XU: Expr = { op: 'param', type: u32T, name: 'xu' };
const call = (fn: string, type: ShaderType, ...args: Expr[]): Expr => ({
  op: 'call',
  type,
  fn,
  args,
});
const bin = (bop: '+' | '-' | '*' | '/' | '%', a: Expr, b: Expr): Expr => ({
  op: 'binop',
  type: a.type,
  bop,
  a,
  b,
});
const vec2 = (a: Expr, b: Expr): Expr => ({ op: 'construct', type: vec2fT, args: [a, b] });
const ref = (name: string, type: ShaderType = f32T): Expr => ({ op: 'varref', type, name });
const sqrt = (e: Expr): Expr => call('sqrt', f32T, e);
const ret = (expr: Expr): Stmt => ({ s: 'return', expr });

function moduleOf(body: Stmt[], extra: Partial<ModuleDecl> = {}): ModuleDecl {
  return {
    consts: [],
    structs: [],
    bindings: [],
    funcs: [{ name: 'k', params: [{ name: 'x', type: f32T }], ret: f32T, body }],
    ...extra,
  };
}

const settleBody = (body: Stmt[]): readonly Stmt[] =>
  settleConstExprs(moduleOf(body)).funcs[0]!.body;

function bound(e: Expr, operand: Expr, replacement: Expr): void {
  expect(settleBody([ret(e)])).toEqual([
    { s: 'let', name: '_c1', expr: operand },
    ret(replacement),
  ]);
}

function unchanged(e: Expr): void {
  expect(settleBody([ret(e)])).toEqual([ret(e)]);
}

const handWrittenSqrt = { name: 'sqrt', params: [], ret: f32T, body: [] } as FuncDecl;

describe('settleConstExprs binds one constant operand of an operation the target refuses', () => {
  it('class D: a call outside the domain of its builtin', () => {
    bound(sqrt(f(-1)), f(-1), sqrt(ref('_c1')));
    bound(call('pow', f32T, f(-2), f(2)), f(2), call('pow', f32T, f(-2), ref('_c1')));
    bound(call('log2', f32T, f(0)), f(0), call('log2', f32T, ref('_c1')));
  });

  it('class D: a component of a vector argument, and an all-zero normalize', () => {
    const v = vec2(f(4), f(-1));
    bound(call('sqrt', vec2fT, v), v, call('sqrt', vec2fT, ref('_c1', vec2fT)));
    const zero = vec2(f(0), f(0));
    bound(call('normalize', vec2fT, zero), zero, call('normalize', vec2fT, ref('_c1', vec2fT)));
  });

  it('smoothstep with equal constant edges stays a bare call in this change', () => {
    unchanged(call('smoothstep', f32T, f(0.25), f(0.25), X));
    unchanged(call('smoothstep', f32T, f(2), f(1), X));
  });

  it('bitcastF32 binds when the bits are infinity or NaN and not otherwise', () => {
    const bits = (v: number): Expr => call('bitcastF32', f32T, u(v));
    bound(bits(2139095040), u(2139095040), call('bitcastF32', f32T, ref('_c1', u32T)));
    bound(bits(2143289344), u(2143289344), call('bitcastF32', f32T, ref('_c1', u32T)));
    bound(bits(4286578688), u(4286578688), call('bitcastF32', f32T, ref('_c1', u32T)));
    unchanged(bits(2147483648));
    unchanged(bits(4286578687));
    unchanged(bits(2139095039));
  });

  it('class D, decision D17: the exact value or the f32 value outside the domain binds', () => {
    const acos = (v: number): Expr => call('acos', f32T, f(v));
    bound(acos(1.0000000001), f(1.0000000001), call('acos', f32T, ref('_c1')));
    bound(acos(1.5), f(1.5), call('acos', f32T, ref('_c1')));
    unchanged(acos(1));
    unchanged(acos(0.5));
  });

  it('class M: ldexp with a constant exponent above 128', () => {
    bound(call('ldexp', f32T, X, i(200)), i(200), call('ldexp', f32T, X, ref('_c1', i32T)));
    unchanged(call('ldexp', f32T, X, i(10)));
  });

  it('class M: extractBits and insertBits with offset + count above 32', () => {
    bound(
      call('extractBits', u32T, XU, u(30), u(5)),
      u(5),
      call('extractBits', u32T, XU, u(30), ref('_c1', u32T)),
    );
    bound(
      call('insertBits', u32T, XU, u(1), u(30), u(5)),
      u(5),
      call('insertBits', u32T, XU, u(1), u(30), ref('_c1', u32T)),
    );
    unchanged(call('extractBits', u32T, XU, u(30), u(2)));
  });

  it('class M: a constant index outside a vector or a fixed array', () => {
    const v = vec2(f(1), X);
    const at = (base: Expr, idx: Expr): Expr => ({ op: 'index', type: f32T, base, idx });
    bound(at(v, i(2)), i(2), at(v, ref('_c1', i32T)));
    bound(at(v, i(-1)), i(-1), at(v, ref('_c1', i32T)));
    unchanged(at(v, i(1)));
    const arr: Expr = { op: 'param', type: arrayT(f32T, 3), name: 'a' };
    bound(at(arr, i(3)), i(3), at(arr, ref('_c1', i32T)));
    unchanged(at(arr, i(2)));
    const open: Expr = { op: 'param', type: arrayT(f32T), name: 'r' };
    unchanged(at(open, i(7)));
  });

  it('class R2: a float operation whose result no f32 holds', () => {
    bound(bin('*', f(3e38), f(10)), f(3e38), bin('*', ref('_c1'), f(10)));
    bound(bin('/', f(1), f(0)), f(1), bin('/', ref('_c1'), f(0)));
    bound(bin('%', f(1), f(0)), f(1), bin('%', ref('_c1'), f(0)));
    bound(bin('+', f(3e38), f(3e38)), f(3e38), bin('+', ref('_c1'), f(3e38)));
    unchanged(bin('*', f(3), f(4)));
    unchanged(bin('*', X, f(3e38)));
  });

  it('class R1: a builtin whose result no f32 holds', () => {
    bound(call('exp', f32T, f(100)), f(100), call('exp', f32T, ref('_c1')));
    bound(call('pow', f32T, f(10), f(40)), f(40), call('pow', f32T, f(10), ref('_c1')));
    bound(call('exp2', f32T, f(200)), f(200), call('exp2', f32T, ref('_c1')));
    bound(
      call('ldexp', f32T, f(1e30), i(100)),
      i(100),
      call('ldexp', f32T, f(1e30), ref('_c1', i32T)),
    );
    unchanged(call('exp', f32T, f(1)));
    unchanged(call('pow', f32T, f(2), f(0.5)));
    unchanged(sqrt(f(4)));
  });

  it('the calls without a proof: every argument constant', () => {
    const v = vec2(f(3), f(4));
    bound(call('length', f32T, v), v, call('length', f32T, ref('_c1', vec2fT)));
    const m: Expr = {
      op: 'construct',
      type: matT(2, 2),
      args: [f(3e38), f(0), f(0), f(3e38)],
    };
    bound(call('determinant', f32T, m), m, call('determinant', f32T, ref('_c1', matT(2, 2))));
    bound(
      call('mix', f32T, f(0), f(3e38), f(3)),
      f(3),
      call('mix', f32T, f(0), f(3e38), ref('_c1')),
    );
    unchanged(call('mix', f32T, f(0), f(3e38), X));
    unchanged(call('length', f32T, vec2(f(3), X)));
  });

  it('an inner operation is bound before the outer one is read', () => {
    const e = sqrt(bin('*', f(3e38), f(10)));
    expect(settleBody([ret(e)])).toEqual([
      { s: 'let', name: '_c1', expr: f(3e38) },
      ret(sqrt(bin('*', ref('_c1'), f(10)))),
    ]);
  });

  it('a constant in a nested block is bound at the top of the function', () => {
    const inner: Stmt = {
      s: 'if',
      arms: [
        {
          cond: { op: 'lit', type: { kind: 'scalar', scalar: 'bool' }, value: true as never },
          body: [ret(sqrt(f(-1)))],
        },
      ],
    };
    const body = settleBody([inner, ret(X)]);
    expect(body[0]).toEqual({ s: 'let', name: '_c2', expr: f(-1) });
    expect(body).toHaveLength(3);
  });

  it('a second run changes nothing, and a new constant takes the next name', () => {
    const once = settleConstExprs(moduleOf([ret(sqrt(f(-1)))]));
    expect(settleConstExprs(once)).toEqual(once);
    const grown = {
      ...once,
      funcs: [{ ...once.funcs[0]!, body: [...once.funcs[0]!.body, ret(sqrt(f(-4)))] }],
    };
    const names = settleConstExprs(grown)
      .funcs[0]!.body.filter((x) => x.s === 'let')
      .map((x) => (x as { name: string }).name);
    expect(names).toEqual(['_c3', '_c1']);
  });

  it('a module constant and a module variable keep their initializers', () => {
    const k: ConstDecl = {
      name: 'K',
      type: f32T,
      wgslValue: 0,
      cpuValue: 0,
      valueExpr: sqrt(f(-1)),
    };
    const m = moduleOf([ret(X)], {
      consts: [k],
      vars: [{ name: 'g', type: f32T, init: bin('*', f(3e38), f(10)), space: 'private' } as never],
    });
    const out = settleConstExprs(m);
    expect(out.consts).toEqual(m.consts);
    expect(out.vars).toEqual(m.vars);
    expect(out.funcs[0]!.body).toEqual([ret(X)]);
  });

  it('a user function is no builtin', () => {
    const e: Expr = {
      op: 'call',
      type: f32T,
      fn: 'sqrt',
      args: [f(-1)],
      declRef: handWrittenSqrt,
    };
    unchanged(e);
  });
});

describe('constFold keeps an operation that no f32 holds', () => {
  const folded = (e: Expr): Expr =>
    (constFold(moduleOf([ret(e)])).funcs[0]!.body[0] as { expr: Expr }).expr;

  it('does not fold 3e38 * 10, 3e38 + 3e38 or -(1e39)', () => {
    expect(folded(bin('*', f(3e38), f(10))).op).toBe('binop');
    expect(folded(bin('+', f(3e38), f(3e38))).op).toBe('binop');
    expect(folded({ op: 'unop', type: f32T, uop: '-', a: f(1e39) } as never).op).toBe('unop');
  });

  it('folds 3 * 4 and an exact builtin whose result an f32 holds', () => {
    expect(folded(bin('*', f(3), f(4)))).toEqual(f(12));
    expect(folded(call('abs', f32T, f(-2)))).toEqual(f(2));
    expect(folded(call('max', f32T, f(3e38), f(1))).op).toBe('lit');
  });
});
