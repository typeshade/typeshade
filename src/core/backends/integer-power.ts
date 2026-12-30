import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../ir/nodes.js';
import type { ShaderType } from '../ir/types.js';
import { mapStmtExpr } from '../ir/visit.js';
import { constTable } from '../passes/const-expr.js';
import { constValue, type Components, type Env } from '../passes/const-value.js';
import { namesInModule, namesVisibleIn } from '../passes/fresh-names.js';
import { mapExpr } from '../passes/opt/ir-transform.js';
import { isAtom, isNonNegative, type SignFacts } from './non-negative.js';
import { markMade } from '../ir/made.js';

type Kind = 'zero' | 'one' | 'even' | 'odd' | 'reciprocal';

const CALLED = ['abs', 'sign', 'step'];

function integerExponent(n: Expr, env: Env): number | undefined {
  const lanes = constValue(n, env);
  const first = lanes?.[0];
  return Number.isInteger(first) && lanes!.every((v) => v === first) ? first : undefined;
}

function remember(
  locals: Map<string, Components>,
  name: string,
  value: Components | undefined,
): void {
  if (value === undefined) locals.delete(name);
  else locals.set(name, value);
}

const call = (fn: string, type: ShaderType, args: readonly Expr[]): Expr => ({
  op: 'call',
  type,
  fn,
  args,
});

function filled(t: ShaderType, value: number): Expr {
  if (t.kind !== 'vec') return { op: 'lit', type: t, value };
  const lane: ShaderType = { kind: 'scalar', scalar: t.elem };
  return { op: 'construct', type: t, args: [{ op: 'lit', type: lane, value }] };
}

function defined(kind: Kind, x: Expr, n: Expr): Expr {
  const t = x.type;
  if (kind === 'zero') return filled(t, 1);
  if (kind === 'one') return x;
  const size = call('pow', t, [call('abs', t, [x]), n]);
  if (kind === 'even') return size;
  // Why: sign(0.) is 0., and 0. times the infinite pow(0., n) of a negative n is NaN, not ECMAScript's Infinity.
  const sign: Expr =
    kind === 'odd'
      ? call('sign', t, [x])
      : {
          op: 'binop',
          type: t,
          bop: '-',
          a: {
            op: 'binop',
            type: t,
            bop: '*',
            a: filled(t, 2),
            b: call('step', t, [filled(t, 0), x]),
          },
          b: filled(t, 1),
        };
  return { op: 'binop', type: t, bop: '*', a: sign, b: size };
}

function helperDecl(name: string, kind: Kind, t: ShaderType): FuncDecl {
  const params = ['x', 'n'].map((p) => ({ name: p, type: t }));
  const [x, n] = params.map((p): Expr => ({ op: 'param', ...p }));
  const body: FuncDecl['body'] = [{ s: 'return', expr: defined(kind, x!, n!) }];
  return { name, params, ret: t, body, opaque: kind === 'zero' || kind === 'one' };
}

export function integerPowers(m: ModuleDecl): ModuleDecl {
  const consts = constTable(m, Math.fround);
  const exponentConsts = constTable(m, Math.fround, true);
  let taken: Set<string> | undefined;
  let changed = false;
  const moduleNames = [
    ...m.bindings,
    ...(m.vars ?? []),
    ...(m.externs ?? []),
    ...(m.overrides ?? []),
  ].map((d) => d.name);
  const helpers = new Map<string, FuncDecl>();
  const helperFor = (kind: Kind, t: ShaderType): FuncDecl => {
    const tag =
      t.kind === 'vec' ? `vec${String(t.n)}${t.elem}` : t.kind === 'scalar' ? t.scalar : '';
    const base = `_pow_${kind}_${tag}`;
    let helper = helpers.get(base);
    if (helper === undefined) {
      taken ??= namesInModule(m);
      let name = base;
      for (let i = 1; taken.has(name); i++) name = `${base}_${String(i)}`;
      taken.add(name);
      helper = markMade(helperDecl(name, kind, t));
      helpers.set(base, helper);
    }
    return helper;
  };
  const funcs = m.funcs.map((fn) => {
    const locals = new Map<string, Components>();
    const nonNegative = new Set<string>();
    const seen = new Set(moduleNames);
    const facts: SignFacts = { env: { consts, locals, round: Math.fround }, nonNegative };
    const exponentLocals = new Map<string, Components>();
    const exponents: Env = {
      consts: exponentConsts,
      locals: exponentLocals,
      round: Math.fround,
      readsIntegerVectors: true,
    };
    let hidden: boolean | undefined;
    const hidesBuiltin = (): boolean => {
      if (hidden === undefined) {
        const names = namesVisibleIn(m, fn);
        hidden = CALLED.some((name) => names.has(name));
      }
      return hidden;
    };
    const rewrite = (e: Expr): Expr => {
      if (e.op !== 'call' || e.fn !== 'pow' || e.declRef !== undefined) return e;
      const [a, n] = e.args as [Expr, Expr];
      const exponent = integerExponent(n, exponents);
      if (exponent === undefined || isNonNegative(a, facts)) return e;
      changed = true;
      const keepsBase = exponent === 1 && constValue(a, facts.env) === undefined;
      if (keepsBase && constValue(a, exponents) === undefined) return a;
      const kind = keepsBase
        ? 'one'
        : exponent === 0
          ? 'zero'
          : exponent % 2 === 0
            ? 'even'
            : exponent > 0
              ? 'odd'
              : 'reciprocal';
      // Why: 1.0 in place of x ** 0.0, or a constant x in place of x ** 1.0, can make a constant expression that Tint refuses, and a function call never is one.
      const inline = kind === 'even' || (kind !== 'zero' && kind !== 'one' && isAtom(a));
      if (inline && !hidesBuiltin()) return defined(kind, a, n);
      const helper = helperFor(kind, a.type);
      return { op: 'call', type: e.type, fn: helper.name, args: [a, n], declRef: helper };
    };
    const visit = (s: Stmt): Stmt => {
      const r = mapStmtExpr(s, (e) => mapExpr(e, rewrite), visit);
      if (r.s === 'let' || r.s === 'var') {
        const fixed = r.s === 'let' && !seen.has(r.name) ? r.expr : undefined;
        seen.add(r.name);
        remember(locals, r.name, fixed && constValue(fixed, facts.env));
        remember(exponentLocals, r.name, fixed && constValue(fixed, exponents));
        if (fixed !== undefined && isNonNegative(fixed, facts)) nonNegative.add(r.name);
        else nonNegative.delete(r.name);
      }
      return r;
    };
    return { ...fn, body: fn.body.map(visit) };
  });
  return changed ? { ...m, funcs: [...helpers.values(), ...funcs] } : m;
}
