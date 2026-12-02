import type { Expr, Stmt, FuncDecl, ModuleDecl, BindingDecl } from '../../ir/nodes.js';
import { eachExpr, eachStmtExpr, mapChildren, mapStmtExpr } from '../../ir/visit.js';
import { f32T, typeKey } from '../../ir/types.js';
import { dslError } from '../../diagnostics/error.js';
import { FP64_GUARD_NAME, FP64_GUARD_TYPE } from '../../fp64/df64-lib.js';
import { helperCallees } from './usage.js';

const GUARD_VALUE = '_fp64_g';

const isGuardFetch = (x: Expr): boolean => x.op === 'call' && x.fn === 'f64Guard';

export const guardFetch = (): Expr => ({ op: 'call', type: f32T, fn: 'f64Guard', args: [] });

const isGuarded = (x: Expr): boolean =>
  isGuardFetch(x) ||
  (x.op === 'binop' && x.bop === '*' && (isGuardFetch(x.a) || isGuardFetch(x.b)));

export function foldGuardChain(e: Expr): Expr {
  const r = mapChildren(e, foldGuardChain);
  if (r.op !== 'binop' || r.bop !== '*') return r;
  const other = isGuardFetch(r.b) ? r.a : isGuardFetch(r.a) ? r.b : undefined;
  return other !== undefined && isGuarded(other) && typeKey(other.type) === typeKey(r.type)
    ? other
    : r;
}

function guardUsers(decls: readonly FuncDecl[]): Set<string> {
  const users = new Set<string>();
  const callees = new Map<string, string[]>();
  for (const d of decls) {
    let reads = false;
    for (const s of d.body)
      eachStmtExpr(s, (e) =>
        eachExpr(e, (x) => {
          if (isGuardFetch(x)) reads = true;
        }),
      );
    if (reads) users.add(d.name);
    callees.set(d.name, helperCallees(d));
  }
  for (let grew = true; grew;) {
    grew = false;
    for (const [name, cs] of callees)
      if (!users.has(name) && cs.some((c) => users.has(c))) {
        users.add(name);
        grew = true;
      }
  }
  return users;
}

export function passGuard(e: Expr, users: ReadonlySet<string>, g: Expr): Expr {
  if (isGuardFetch(e)) return g;
  const r = mapChildren(e, (c) => passGuard(c, users, g));
  if (r.op !== 'call' || !users.has(r.fn)) return r;
  const { declRef: _stale, ...call } = r;
  return { ...call, args: [...r.args, g] };
}

// Why: WGSL's uniformity analysis reads `var<private>` as non-uniform, and Tint then refuses an f64
// comparison that decides a branch around `textureSample`; a parameter is as uniform as its arguments.
function threadHelper(d: FuncDecl, users: ReadonlySet<string>): FuncDecl {
  if (!users.has(d.name)) return d;
  const g: Expr = { op: 'param', type: f32T, name: GUARD_VALUE };
  return {
    ...d,
    params: [...d.params, { name: GUARD_VALUE, type: f32T }],
    body: d.body.map((s) => mapStmtExpr(s, (e) => passGuard(foldGuardChain(e), users, g))),
  };
}

function boundNames(f: FuncDecl): Set<string> {
  const names = new Set(f.params.map((p) => p.name));
  const visit = (s: Stmt): void => {
    if (s.s === 'let' || s.s === 'var') names.add(s.name);
    eachStmtExpr(s, () => {}, visit);
  };
  for (const s of f.body) visit(s);
  return names;
}

export function bodyHas(f: FuncDecl, hit: (x: Expr) => boolean): boolean {
  let found = false;
  for (const s of f.body)
    eachStmtExpr(s, (e) =>
      eachExpr(e, (x) => {
        if (hit(x)) found = true;
      }),
    );
  return found;
}

function readsGuardOnce(f: FuncDecl): boolean {
  const first = f.body[0];
  if (first?.s !== 'let' || !isGuardFetch(first.expr)) return false;
  let n = 0;
  for (const s of f.body)
    eachStmtExpr(s, (e) =>
      eachExpr(e, (x) => {
        if (isGuardFetch(x)) n++;
      }),
    );
  return n === 1;
}

export function hoistGuardFetch(m: ModuleDecl): ModuleDecl {
  if (!m.funcs.some((f) => bodyHas(f, isGuardFetch) && !readsGuardOnce(f))) return m;
  const replace = (g: Expr): ((e: Expr) => Expr) => {
    const r = (e: Expr): Expr => (isGuardFetch(e) ? g : mapChildren(e, r));
    return r;
  };
  const moduleNames = new Set<string>([
    ...m.bindings.map((b) => b.name),
    ...m.consts.map((c) => c.name),
    ...(m.vars ?? []).map((v) => v.name),
    ...(m.externs ?? []).map((v) => v.name),
    ...(m.overrides ?? []).map((o) => o.name),
    ...m.funcs.map((f) => f.name),
  ]);
  const funcs = m.funcs.map((f) => {
    if (!bodyHas(f, isGuardFetch) || readsGuardOnce(f)) return f;
    const taken = boundNames(f);
    let name = GUARD_VALUE;
    for (let i = 1; taken.has(name) || moduleNames.has(name); i++) name = `${GUARD_VALUE}${i}`;
    const to = replace({ op: 'varref', type: f32T, name });
    return {
      ...f,
      body: [
        { s: 'let' as const, name, expr: guardFetch() },
        ...f.body.map((s) => mapStmtExpr(s, to)),
      ],
    };
  });
  return { ...m, funcs };
}

interface GuardPlan {
  readonly users: ReadonlySet<string>;
  readonly helpers: ReadonlyMap<string, FuncDecl>;
}
const GUARD_PLANS = new WeakMap<readonly FuncDecl[], GuardPlan>();
export function guardPlan(order: readonly FuncDecl[]): GuardPlan {
  let plan = GUARD_PLANS.get(order);
  if (plan === undefined) {
    const users = guardUsers(order);
    plan = { users, helpers: new Map(order.map((d) => [d.name, threadHelper(d, users)])) };
    GUARD_PLANS.set(order, plan);
  }
  return plan;
}

export function injectGuard(bindings: BindingDecl[]): void {
  const at = bindings.findIndex((b) => b.name === FP64_GUARD_NAME);
  if (at >= 0) {
    const existing = bindings[at]!;
    if (typeKey(existing.type) !== typeKey(FP64_GUARD_TYPE)) {
      throw dslError(
        'SD0042',
        `binding '${FP64_GUARD_NAME}' exists but is ${existing.space} ${typeKey(existing.type)}`,
      );
    }
    if (existing.precision === undefined) bindings[at] = { ...existing, precision: 'highp' };
  } else {
    const g0 = bindings.filter((b) => b.group === 0);
    const slot = g0.length ? Math.max(...g0.map((b) => b.binding)) + 1 : 0;
    bindings.push({
      group: 0,
      binding: slot,
      name: FP64_GUARD_NAME,
      space: 'uniform',
      // Why: a texture, since a driver (Windows, NVIDIA) specializes a pipeline on a uniform's value and folds the guard away.
      type: FP64_GUARD_TYPE,
      // Why: GLSL ES 3.00 gives `sampler2D` a default precision of lowp in both stages.
      precision: 'highp',
    });
  }
}
