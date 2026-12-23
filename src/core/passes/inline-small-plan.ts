import { stageOf } from '../ir/index.js';
import type { Expr, FuncDecl, ModuleDecl } from '../ir/index.js';
import { eachBlockStmt as eachBodyStmt, eachBodyExpr } from './opt/sroa/blocks.js';
import { BARRIER_INTRINSICS, DERIVATIVE_INTRINSICS, SUBGROUP_INTRINSICS } from '../intrinsics.js';
import { EFFECTFUL_INTRINSICS, type FnWrites } from './effects.js';
import { collectLocals } from './opt/expr-utils.js';
import { settledFn } from './inline-small-cost.js';
import type { InlineFacts } from './inline-small-facts.js';

export const SMALL_BODY_COST = 8;

export const isEntry = (f: FuncDecl): boolean => stageOf(f) !== undefined;

export const isLeaf = (e: Expr): boolean =>
  e.op === 'lit' ||
  e.op === 'constref' ||
  e.op === 'overrideref' ||
  e.op === 'externref' ||
  e.op === 'param' ||
  e.op === 'varref';

const INVARIANT_INDEX: ReadonlySet<string> = new Set([
  'lit',
  'constref',
  'overrideref',
  'param',
  'varref',
]);

const isLocalPlace = (e: Expr): boolean => {
  if (e.op === 'param' || e.op === 'varref') return true;
  if (e.op === 'member') return isLocalPlace(e.base);
  if (e.op === 'index') return INVARIANT_INDEX.has(e.idx.op) && isLocalPlace(e.base);
  return false;
};

export const isAggregatePlace = (e: Expr): boolean =>
  (e.op === 'member' || e.op === 'index') &&
  (e.type.kind === 'struct' || e.type.kind === 'array') &&
  isLocalPlace(e);

const targetRoot = (e: Expr): Expr =>
  e.op === 'index' || e.op === 'member' ? targetRoot(e.base) : e;

const SENSITIVE_INTRINSICS: ReadonlySet<string> = new Set([
  ...DERIVATIVE_INTRINSICS,
  ...BARRIER_INTRINSICS,
  ...SUBGROUP_INTRINSICS,
]);

export function sensitiveFns(m: ModuleDecl, facts: InlineFacts): ReadonlySet<string> {
  const declared = new Set(m.funcs.map((f) => f.name));
  const direct = new Set<string>();
  const callees = new Map<string, Set<string>>();
  for (const f of m.funcs) {
    const out = new Set<string>();
    for (const name of facts.sites(f).keys()) {
      if (declared.has(name)) out.add(name);
      else if (SENSITIVE_INTRINSICS.has(name)) direct.add(f.name);
    }
    callees.set(f.name, out);
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of m.funcs)
      if (!direct.has(f.name) && [...callees.get(f.name)!].some((c) => direct.has(c))) {
        direct.add(f.name);
        changed = true;
      }
  }
  return direct;
}

export interface Plan {
  readonly fn: FuncDecl;
  readonly ret: Expr | undefined;
  readonly uses: ReadonlyMap<string, number>;
  readonly assigned: ReadonlySet<string>;
  readonly free: ReadonlySet<string>;
}

const STRAIGHT_LINE: ReadonlySet<string> = new Set([
  'let',
  'var',
  'assign',
  'assignOp',
  'if',
  'switch',
  'return',
]);

export function isStraightLine(f: FuncDecl): boolean {
  let plain = true;
  eachBodyStmt(f.body, (s) => {
    if (!STRAIGHT_LINE.has(s.s)) plain = false;
  });
  return plain;
}

export function planOf(
  f: FuncDecl,
  funcs: readonly FuncDecl[],
  facts: InlineFacts,
  writes: FnWrites,
  sensitive: ReadonlySet<string>,
): Plan | undefined {
  if (isEntry(f) || f.opaque === true || f.kernel === true || f.ret.kind === 'void')
    return undefined;
  if (f.params.some((p) => p.mode === 'inout')) return undefined;
  if ((writes.get(f.name)?.size ?? 0) > 0 || sensitive.has(f.name)) return undefined;
  const effectful = facts
    .writes(f)
    .calls.some((c) => EFFECTFUL_INTRINSICS.has(c.fn) || (writes.get(c.fn)?.size ?? 0) > 0);
  if (effectful || facts.raw(f)) return undefined;
  if (!facts.plain(f) || !facts.totals(funcs).has(f.name) || facts.sites(f).has(f.name))
    return undefined;
  return facts.shape(f);
}

export function shapeOf(f: FuncDecl): Plan {
  const names = new Set(f.params.map((p) => p.name));
  const uses = new Map<string, number>();
  eachBodyExpr(f.body, (e) => {
    if ((e.op === 'param' || e.op === 'varref') && names.has(e.name))
      uses.set(e.name, (uses.get(e.name) ?? 0) + 1);
  });
  const assigned = new Set<string>();
  eachBodyStmt(f.body, (s) => {
    if (s.s !== 'assign' && s.s !== 'assignOp') return;
    const root = targetRoot(s.target);
    if ((root.op === 'param' || root.op === 'varref') && names.has(root.name))
      assigned.add(root.name);
  });
  const only = f.body.length === 1 ? f.body[0] : undefined;
  const ret = only?.s === 'return' ? only.expr : undefined;
  const own = new Set(names);
  collectLocals(f.body, own);
  const free = new Set<string>();
  eachBodyExpr(f.body, (e) => {
    if (e.op === 'call') free.add(e.fn);
    else if ('name' in e && !own.has(e.name)) free.add(e.name);
  });
  return { fn: f, ret, uses, assigned, free };
}

export function settledPlan(
  plan: Plan,
  m: ModuleDecl,
  facts: InlineFacts,
  writes: FnWrites,
  sensitive: ReadonlySet<string>,
): Plan | undefined {
  if (facts.totals(m.funcs).get(plan.fn.name) === 1 || facts.cost(plan.fn) <= SMALL_BODY_COST)
    return plan;
  const fn = settledFn(plan.fn, m);
  const out =
    facts.cost(fn) <= SMALL_BODY_COST ? planOf(fn, m.funcs, facts, writes, sensitive) : undefined;
  return out;
}

export function shadows(plan: Plan, f: FuncDecl): boolean {
  const declared = new Set(f.params.map((p) => p.name));
  collectLocals(f.body, declared);
  return [...plan.free].some((n) => declared.has(n));
}
