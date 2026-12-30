// Implements: Rule 11.27 (docs/language-design.md; traced in reqs/).

/* Why: WGSL evaluates a const-expression when it creates the shader and makes some of them an
error (#368): an integer division by zero, a shift amount past 31, a shift left, sum, difference,
product, division or negation of abstract integers whose value its type cannot hold, `u32(-1)`,
and a `clamp` with crossed bounds. Measured on Tint (Chromium, SwiftShader); the same operation
on a value the shader computes has an answer, which the CPU oracle computes. ANGLE (the GLSL
path) compiled `uint a = (7u / 0u);` with `WARNING: '/' : Divide by zero error during constant
folding` and a value of its own choosing, so both targets get the WGSL answer. A float constant
converted to an integer saturates, and Tint saturates a literal at the ends of the integer range
but a named `f32` at the largest `f32` inside it (#578). Tint also evaluates a float operation
and an element of a constant array, so `x / u32(f32(0u) - 1.0)` and `x / u32(A[0])` for
`const A = array(-1., 2.)` are refused: the first is read from a `let`, and this pass does not settle the second. */

import type { BinOp, Expr, ModuleDecl, Stmt } from '../ir/nodes.js';
import type { ShaderType } from '../ir/types.js';
import { typeKey } from '../ir/types.js';
import { mapStmtExpr } from '../ir/visit.js';
import { scalarBin } from '../scalar-arith.js';
import { exprHasEffect, fnWrites, type FnWrites } from './effects.js';
import { mapExpr } from './opt/ir-transform.js';
import { intElemOf, wrapInt } from './opt/expr-utils.js';
import { constValue, I32_MIN, zip, type Components, type Env } from './const-value.js';
import { checkedOperand } from './const-bind.js';
import { checksRightOperand, overrideOperands, readsOverride } from './override-operands.js';
import { keyOf } from './opt/expr-utils/key.js';
import { mapChildren } from '../ir/visit.js';
import { liftRunTimeConstants, type EntryOwner } from './const-lift.js';
import { foldInDoubles } from './opt/const-fold.js';
import { declaredNames } from './kernel-lower-ir/names.js';
import { castOf } from '../ir/cast-of.js';
import { typingOperands } from './abstract-type.js';

const liftFloating = (
  m: ModuleDecl,
  floating: readonly Env[],
  entries: EntryOwner,
  settle?: (initializer: Expr) => Expr,
): ModuleDecl => {
  const envs = {
    integers: { consts: constTable(m) },
    floating: throughIntegerVectors(floating),
  };
  return liftRunTimeConstants(
    m,
    (e) => checkedOperand(e, floating) !== undefined || isRefusedThroughFloats(e, envs),
    settle,
    entries,
  );
};

export function spellConstant(values: Components, t: ShaderType): Expr {
  if (t.kind !== 'vec') return { op: 'lit', type: t, value: values[0]! };
  const elem: ShaderType = { kind: 'scalar', scalar: t.elem };
  return {
    op: 'construct',
    type: t,
    args: Array.from({ length: t.n }, (_, i) => ({
      op: 'lit' as const,
      type: elem,
      value: values[values.length === 1 ? 0 : i]!,
    })),
  };
}

function isAbstract(e: Expr): boolean {
  if (e.type.kind !== 'scalar' || e.type.scalar !== 'i32') return false;
  if (e.op === 'lit') return true;
  return typingOperands(e)?.every(isAbstract) ?? false;
}

function refusedOverConstants(
  e: Extract<Expr, { op: 'binop' }>,
  a: Components,
  b: Components,
  int: 'i32' | 'u32',
): boolean {
  const lo = int === 'i32' ? I32_MIN : 0;
  const hi = int === 'i32' ? 2147483647 : 4294967295;
  const abstract = isAbstract(e);
  const refused = zip(a, b, (x, y) => {
    let exact: number;
    switch (e.bop) {
      case '+':
      case '-':
      case '*':
        if (!abstract) return 0;
        exact = e.bop === '+' ? x + y : e.bop === '-' ? x - y : x * y;
        break;
      case '/':
        exact = y === 0 ? x : Math.trunc(x / y);
        break;
      case '%':
        return !abstract && int === 'i32' && x === I32_MIN && y === -1 ? 1 : 0;
      case '<<':
        exact = x * 2 ** (y & 31);
        break;
      default:
        return 0;
    }
    return exact < lo || exact > hi ? 1 : 0;
  });
  return refused !== undefined && refused.includes(1);
}

const throughIntegerVectors = (floating: readonly Env[]): Env[] =>
  floating.map((env) => ({ ...env, memo: new WeakMap(), readsIntegerVectors: true }));

interface Envs {
  readonly integers: Env;
  readonly floating: readonly Env[];
}

function isRefusedDivisor(bop: BinOp, b: Expr, { integers, floating }: Envs): boolean {
  if (intElemOf(b.type) === undefined || constValue(b, integers) !== undefined) return false;
  const refused = (x: number): boolean =>
    bop === '<<' || bop === '>>' ? x < 0 || x > 31 : x === 0;
  return floating.some((env) => constValue(b, env)?.some(refused) === true);
}

function isRefusedThroughFloats(e: Expr, envs: Envs): boolean {
  const int = intElemOf(e.type);
  if (e.op !== 'binop' || int === undefined || !checksRightOperand(e.bop)) return false;
  if (isRefusedDivisor(e.bop, e.b, envs)) return true;
  const { integers, floating } = envs;
  if (constValue(e.a, integers) !== undefined && constValue(e.b, integers) !== undefined)
    return false;
  return floating.some((env) => {
    const a = constValue(e.a, env);
    const b = a && constValue(e.b, env);
    return a !== undefined && b !== undefined && refusedOverConstants(e, a, b, int);
  });
}

function settleRight(bop: BinOp, b: Expr, env: Env): Expr {
  if (intElemOf(b.type) === undefined) return b;
  const v = constValue(b, env);
  if (v === undefined) return b;
  const fix =
    (bop === '/' || bop === '%') && v.includes(0)
      ? (x: number) => x || 1
      : (bop === '<<' || bop === '>>') && v.some((x) => x > 31)
        ? (x: number) => x & 31
        : undefined;
  return fix ? spellConstant(v.map(fix), b.type) : b;
}

function settleNode(e: Expr, env: Env, writes: () => FnWrites): Expr {
  const int = intElemOf(e.type);
  if (e.op === 'call' && e.fn === 'clamp') return settleClamp(e, env);
  if (int === undefined) return e;
  switch (e.op) {
    case 'binop': {
      const b = settleRight(e.bop, e.b, env);
      if (b !== e.b && (e.bop === '/' || e.bop === '%')) {
        const d = constValue(b, env);
        if (d !== undefined && d.every((x) => x === 1)) {
          if (e.bop === '/' && typeKey(e.a.type) === typeKey(e.type)) return e.a;
          if (e.bop === '%' && !exprHasEffect(e.a, writes())) return spellConstant([0], e.type);
        }
      }
      const r = b === e.b ? e : { ...e, b };
      const x = constValue(r.a, env);
      const y = x && constValue(r.b, env);
      if (x === undefined || y === undefined || !refusedOverConstants(r, x, y, int)) return r;
      const v = zip(x, y, (p, q) => scalarBin(r.bop, p, q, int));
      return v === undefined ? r : spellConstant(v, r.type);
    }
    case 'unop': {
      const a = isAbstract(e) ? constValue(e.a, env) : undefined;
      if (a === undefined || !a.includes(I32_MIN)) return e;
      return spellConstant(
        a.map((v) => wrapInt(-v, int)),
        e.type,
      );
    }
    case 'call': {
      if (castOf(e) !== 'u32' || e.args.length !== 1) return e;
      const arg = e.args[0]!;
      if (arg.op === 'select' && arg.type.kind === 'scalar') {
        const arm = (x: Expr): Expr => {
          if (!isAbstract(x)) return { op: 'call', type: e.type, fn: 'u32', args: [x] };
          const v = constValue(x, env);
          return v === undefined
            ? { op: 'call', type: e.type, fn: 'u32', args: [x] }
            : spellConstant([wrapInt(v[0]!, 'u32')], e.type);
        };
        if (isAbstract(arg.ifTrue) || isAbstract(arg.ifFalse)) {
          return {
            op: 'select',
            type: e.type,
            cond: arg.cond,
            ifTrue: arm(arg.ifTrue),
            ifFalse: arm(arg.ifFalse),
          };
        }
      }
      if (!isAbstract(arg)) return e;
      const v = constValue(arg, env);
      return v === undefined || v[0]! >= 0 ? e : spellConstant([wrapInt(v[0]!, 'u32')], e.type);
    }
    default:
      return e;
  }
}

function settleClamp(e: Extract<Expr, { op: 'call' }>, env: Env): Expr {
  if (e.declRef !== undefined || e.args.length !== 3) return e;
  const [x, low, high] = e.args as [Expr, Expr, Expr];
  const lo = constValue(low, env);
  const hi = lo && constValue(high, env);
  const crossed = lo && hi && zip(lo, hi, (l, h) => (l > h ? 1 : 0));
  if (crossed === undefined || !crossed.includes(1)) return e;
  const max: Expr = { op: 'call', type: e.type, fn: 'max', args: [x, low] };
  return { op: 'call', type: e.type, fn: 'min', args: [max, high] };
}

function settleStmt(
  s: Stmt,
  f: (e: Expr) => Expr,
  env: Env,
  divisor: (bop: BinOp, e: Expr) => Expr,
): Stmt {
  const r = mapStmtExpr(
    s,
    (e) => mapExpr(e, f),
    (b) => settleStmt(b, f, env, divisor),
  );
  if (r.s !== 'assignOp' || intElemOf(r.target.type) === undefined) return r;
  const expr = divisor(r.bop, settleRight(r.bop, r.expr, env));
  return expr === r.expr ? r : { ...r, expr };
}

function constEntry(c: ModuleDecl['consts'][number], valueExpr: Expr | undefined, env: Env) {
  return valueExpr !== undefined
    ? constValue(valueExpr, env)
    : c.type.kind === 'scalar' && c.type.scalar !== 'bool'
      ? [c.wgslValue]
      : undefined;
}

export function constTable(
  m: ModuleDecl,
  round?: (x: number) => number,
  readsIntegerVectors = false,
): ReadonlyMap<string, Components> {
  const consts = new Map<string, Components>();
  for (const c of m.consts) {
    const v = constEntry(c, c.valueExpr, { consts, round, readsIntegerVectors });
    if (v !== undefined) consts.set(c.name, v);
  }
  return consts;
}

const floatingEnvs = (m: ModuleDecl): Env[] =>
  [Number, Math.fround].map((round) => ({
    consts: constTable(m, round),
    memo: new WeakMap(),
    round,
  }));

export const liftConstants = (m: ModuleDecl): ModuleDecl =>
  liftFloating(m, floatingEnvs(m), 'module', foldInDoubles);

export function settleConstExprs(m: ModuleDecl, entries: EntryOwner = 'module'): ModuleDecl {
  const consts = new Map<string, Components>();
  let table: FnWrites | undefined;
  const writes = (): FnWrites => (table ??= fnWrites(m));
  const early: Env = { consts };
  const settledConsts = m.consts.map((c) => {
    const valueExpr =
      c.valueExpr === undefined
        ? undefined
        : mapExpr(c.valueExpr, (e) => settleNode(e, early, writes));
    const value = constEntry(c, valueExpr, early);
    if (value !== undefined) consts.set(c.name, value);
    return valueExpr === undefined ? c : { ...c, valueExpr };
  });
  const env: Env = { consts, memo: new WeakMap() };
  const settled = { ...m, consts: settledConsts };
  const floating = floatingEnvs(settled);
  const envs = { integers: env, floating: throughIntegerVectors(floating) };
  const lifted = liftFloating(settled, floating, entries);
  const declared = declaredNames(lifted);
  const f = (e: Expr): Expr => settleNode(e, env, writes);
  return {
    ...lifted,
    vars: lifted.vars?.map((v) => (v.init === undefined ? v : { ...v, init: mapExpr(v.init, f) })),
    funcs: lifted.funcs.map((fn) => {
      const lets: Stmt[] = [];
      let next = fn.body.length;
      const bind = (operand: Expr): Expr => {
        let name: string;
        do name = `_c${next++}`;
        while (declared.has(name));
        lets.push({ s: 'let', name, expr: operand });
        return { op: 'varref', type: operand.type, name };
      };
      const boundReads = new Map<string, Expr>();
      const bindOverride = (operand: Expr): Expr => {
        const key = keyOf(operand);
        const bound = boundReads.get(key) ?? bind(operand);
        boundReads.set(key, bound);
        return bound;
      };
      const g = (x: Expr): Expr => {
        const e = f(x);
        const checked = checkedOperand(e, floating);
        if (checked !== undefined) return mapChildren(e, (c) => (c === checked ? bind(c) : c));
        if (e.op === 'binop' && isRefusedThroughFloats(e, envs)) return { ...e, b: bind(e.b) };
        const reads = overrideOperands(e, (x) => constValue(x, env));
        return reads.length === 0
          ? e
          : mapChildren(e, (c) => (reads.includes(c) ? bindOverride(c) : c));
      };
      const divisor = (bop: BinOp, e: Expr): Expr =>
        checksRightOperand(bop) && (readsOverride(e) || isRefusedDivisor(bop, e, envs))
          ? bindOverride(e)
          : e;
      const body = fn.body.map((s) => settleStmt(s, g, env, divisor));
      return { ...fn, body: [...lets, ...body] };
    }),
  };
}
