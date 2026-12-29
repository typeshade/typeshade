import type { Expr, Stmt } from '../../../core/ir/nodes.js'; // Implements: Rule 7.9 (docs/language-design.md; traced in reqs/).
import { madeNamer } from '../../../core/ir/marked-names.js';
import { eachExpr } from '../../../core/ir/visit.js';
import { collectLocals } from '../../../core/passes/opt/expr-utils/statements.js';
import { inTheUnitNamed, movedTempOf, unitOf } from '../sequence/moved.js';

type If = Extract<Stmt, { s: 'if' }>;
type Store = Extract<Stmt, { s: 'assign' | 'assignOp' }>;

const isStore = (s: Stmt): s is Store => s.s === 'assign' || s.s === 'assignOp';

function guardedOf(s: Stmt): Stmt | undefined {
  if (s.s !== 'if' || unitOf(s) !== undefined || s.elseBody !== undefined) return undefined;
  const [arm, ...others] = s.arms;
  return others.length === 0 && arm!.body.length === 1 ? arm!.body[0] : undefined;
}

function unitBefore(out: readonly Stmt[], unit: string): number {
  let start = out.length;
  if (start > 1 && unitOf(out[start - 1]!) === undefined) start--;
  if (start === 0 || unitOf(out[start - 1]!) !== unit) return out.length;
  while (start > 0 && unitOf(out[start - 1]!) === unit) start--;
  return start;
}

function readsATempOf(run: readonly Stmt[], cond: Expr): boolean {
  const temps = new Set(run.map(movedTempOf));
  let found = false;
  eachExpr(cond, (x) => {
    if (x.op === 'varref' && temps.has(x.name)) found = true;
  });
  return found;
}

function heldStore(guard: If, store: Store, fresh: (hint: string) => string): Stmt[] {
  const held: Stmt[] = [];
  const hold = (e: Expr, hint: string): Expr => {
    if (e.op === 'lit') return e;
    const name = fresh(hint);
    held.push({ s: 'let', name, expr: e });
    return { op: 'varref', type: e.type, name };
  };
  const indices = new Map<Expr, Expr>();
  const place = (e: Expr): Expr => {
    if (e.op === 'member') return { ...e, base: place(e.base) };
    if (e.op !== 'index') return e;
    const base = place(e.base);
    const idx = hold(e.idx, '_at');
    indices.set(e.idx, idx);
    return { ...e, base, idx };
  };
  const target = place(store.target);
  const old = store.s === 'assignOp' ? hold(target, '_old') : undefined;
  const value = hold(store.expr, '_value');
  const expr: Expr =
    store.s === 'assignOp' && old !== undefined
      ? { op: 'binop', type: target.type, bop: store.bop, a: old, b: value }
      : value;
  const span = store.span === undefined ? {} : { span: store.span };
  const inside = (e: Expr): Expr => {
    const known = indices.get(e);
    if (known !== undefined) return known;
    return e.op === 'call' ? { ...e, args: e.args.map(inside) } : e;
  };
  const [arm] = guard.arms;
  const cond = arm!.cond.op === 'compare' ? { ...arm!.cond, a: inside(arm!.cond.a) } : arm!.cond;
  const body: Stmt[] = [{ s: 'assign', target, expr, ...span }];
  return [...held.map((s) => ({ ...s, ...span })), { ...guard, arms: [{ cond, body }] }];
}

export function rejoinGuardedUnits(params: readonly string[], body: readonly Stmt[]): Stmt[] {
  const taken = new Set(params);
  collectLocals(body, taken);
  const fresh = madeNamer(taken);
  const within = (sts: readonly Stmt[]): Stmt[] => {
    const out: Stmt[] = [];
    for (const s of sts.map(inside)) {
      const guarded = guardedOf(s);
      const unit = guarded === undefined ? undefined : unitOf(guarded);
      const start = unit === undefined ? out.length : unitBefore(out, unit);
      if (guarded === undefined || unit === undefined || start === out.length) {
        out.push(s);
        continue;
      }
      const run = out.splice(start);
      if (isStore(guarded)) {
        const [guard, ...held] = heldStore(s as If, guarded, fresh).reverse();
        out.push(...inTheUnitNamed(unit, [...run, ...held.reverse()]), guard!);
      } else {
        const [arm] = (s as If).arms;
        const whole = [...run, guarded];
        if (readsATempOf(run, arm!.cond)) out.push(...whole);
        else out.push({ ...(s as If), arms: [{ ...arm!, body: whole }] });
      }
    }
    return out;
  };
  const inside = (s: Stmt): Stmt => {
    if (s.s === 'for') return { ...s, body: within(s.body) };
    if (s.s === 'if')
      return {
        ...s,
        arms: s.arms.map((a) => ({ ...a, body: within(a.body) })),
        ...(s.elseBody === undefined ? {} : { elseBody: within(s.elseBody) }),
      };
    if (s.s !== 'switch') return s;
    return {
      ...s,
      cases: s.cases.map((c) => ({ ...c, body: within(c.body) })),
      ...(s.defaultBody === undefined ? {} : { defaultBody: within(s.defaultBody) }),
    };
  };
  return within(body);
}
