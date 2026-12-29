// Implements: Rule 8.22 (docs/language-design.md; traced in reqs/).

import { isMadeName, madeName, shownName } from '../../../core/ir/marked-names.js';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { inScope, type InlinedScope } from '../../../core/ir/scoped-names.js';
import type { SourceSpan } from '../../../core/ir/span.js';
import { mapChildren, mapStmtExpr } from '../../../core/ir/visit.js';
import {
  besideInUnit,
  isReadAtCall,
  readAsWritten,
  unitOf,
  withRenamedTemps,
} from '../sequence/moved.js';
import { mapInOrder } from '../sequence/ordered-select.js';
import { KERNEL_LOOPS } from './array-methods/loop-limits.js';
import { untilItDecides } from './array-methods/first-decision.js';
import type { KernelAccess } from './kernel-access.js';
import { isMemoryName } from '../../../core/passes/caller-memory.js';
import { isChosenHandle } from './canonical-handles/mark.js';
import { asWaitingLoop, inTheUnit, unitOfLast, unitsOf } from './kernel-waiting.js';
import { clash, orderOfLoops } from './kernel-order.js';
import { InlinedCallee, renameInlined, type Inlining } from './kernel-scoped-names.js';

const WRITTEN_IN = new WeakSet<FuncDecl>();

export function withoutKernelLoops(funcs: readonly FuncDecl[]): FuncDecl[] {
  let kept = funcs.filter((f) => !KERNEL_LOOPS.has(f));
  for (let size = -1; size !== kept.length;) {
    size = kept.length;
    const called = new Set(kept.flatMap((f) => calledIn(f.body)));
    kept = kept.filter(
      (f) =>
        !WRITTEN_IN.has(f) ||
        called.has(f) ||
        !f.params.some((p) => p.type.kind === 'array' && p.type.size === undefined),
    );
  }
  return kept;
}

export interface KernelInlineGap {
  readonly fn: string;
  readonly why: 'return' | 'header' | 'order';
  readonly at?: SourceSpan | undefined;
}

export function gapSentence(why: KernelInlineGap['why'], array: string, written: string): string {
  switch (why) {
    case 'return':
      return `A method on ${array} hands its elements to a function that returns from inside its body${written}: end it with one return.`;
    case 'header':
      return `A method on ${array} is called in a loop's header, where it would run on every iteration. Read it into a const before the loop.`;
    case 'order':
      return `A method on ${array} is part of an expression that reads or writes a variable that its function also uses, or that may not run it, which is not supported yet. Read it into a const in a statement of its own first.`;
  }
}

export function inlineKernelMethods(
  body: readonly Stmt[],
  params: readonly string[],
  gaps: KernelInlineGap[],
  names: Map<string, string>,
  inlining: Inlining,
  access: KernelAccess,
): Stmt[] {
  const taken = new Set(params);
  const visit = (x: Expr): Expr => {
    if (x.op === 'varref') taken.add(x.name);
    return mapChildren(x, visit);
  };
  const declared = (s: Stmt): Stmt => {
    if (s.s === 'let' || s.s === 'var') taken.add(s.name);
    return mapStmtExpr(s, visit, declared);
  };
  body.forEach(declared);
  const fresh = (base: string): string => {
    const stem = `${shownName(base)}_k`;
    let name = madeName(stem);
    for (let n = 1; taken.has(name); n++) name = madeName(`${stem}${String(n)}`);
    taken.add(name);
    return name;
  };
  return block(body, new Set(), { fresh, gaps, names, inlining, access });
}

interface Ctx {
  readonly fresh: (base: string) => string;
  readonly gaps: KernelInlineGap[];
  readonly names: Map<string, string>;
  readonly inlining: Inlining;
  readonly access: KernelAccess;
  readonly scope?: InlinedScope | undefined;
  readonly site?: SourceSpan | undefined;
}

const inlined = (e: Expr, callbacks: ReadonlySet<FuncDecl>): FuncDecl | undefined =>
  e.op === 'call' &&
  e.declRef !== undefined &&
  (KERNEL_LOOPS.has(e.declRef) || callbacks.has(e.declRef))
    ? e.declRef
    : undefined;

function block(sts: readonly Stmt[], callbacks: ReadonlySet<FuncDecl>, c: Ctx): Stmt[] {
  const out: Stmt[] = [];
  for (const run of unitsOf(sts)) {
    const clashes =
      run.length > 1 && run.some((s) => callsIn(s, callbacks)) && clash(run, c.access);
    for (const st of run) out.push(...statement(st, callbacks, c, clashes));
  }
  return out;
}

function statement(st: Stmt, callbacks: ReadonlySet<FuncDecl>, c: Ctx, clashes: boolean): Stmt[] {
  const nested = (sts: readonly Stmt[]): Stmt[] => block(sts, callbacks, c);
  let s: Stmt = st;
  if (s.s === 'if') {
    s = {
      ...s,
      arms: s.arms.map((a) => ({ cond: a.cond, body: nested(a.body) })),
      ...(s.elseBody !== undefined ? { elseBody: nested(s.elseBody) } : {}),
    };
  } else if (s.s === 'for') {
    const header =
      [s.init, s.update].some((h) => callsIn(h, callbacks)) || hasCall(s.cond, callbacks);
    if (header) {
      const fn = firstCall([s.init, s.update], s.cond, callbacks);
      if (fn !== undefined) c.gaps.push({ fn: fn.name, why: 'header' });
    }
    s = { ...s, body: nested(s.body) };
  } else if (s.s === 'switch') {
    s = {
      ...s,
      cases: s.cases.map((c) => ({ values: c.values, body: nested(c.body) })),
      ...(s.defaultBody !== undefined ? { defaultBody: nested(s.defaultBody) } : {}),
    };
  }
  if (s.s === 'for') return [s];

  if ((s.s === 'let' || s.s === 'var') && (s.s === 'let' ? s.expr : s.init) !== undefined) {
    const value = s.s === 'let' ? s.expr : s.init!;
    const fn = inlined(value, callbacks);
    const alone = value.op === 'call' && !value.args.some((a) => hasCall(a, callbacks));
    if (fn !== undefined && alone && !clashes) {
      const w = written(value, fn, callbacks, c);
      if (w === undefined) return [s];
      const result = w.result;
      const own = result?.op === 'varref' ? w.declared.get(result.name) : undefined;
      if (own !== undefined && result !== undefined && result.op === 'varref') {
        c.names.delete(result.name);
        renameInlined(c.inlining.scopes, result.name, s.name);
        return w.before.map((b) => rename(b, result.name, s.name));
      }
      if (result !== undefined)
        return [
          ...w.before,
          { ...s, ...(s.s === 'let' ? { expr: result } : { init: result }) } as Stmt,
        ];
    }
  }

  const before: Stmt[] = [];
  const order = callsIn(s, callbacks)
    ? orderOfLoops(s, (x) => inlined(x, callbacks), c.access)
    : undefined;
  for (const e of order?.refused ?? []) c.gaps.push({ fn: e.fn, why: 'order', at: e.span });
  const waits = order !== undefined && (clashes || order.waits);
  const rewrite = (e: Expr): Expr => {
    const x = mapInOrder(e, rewrite);
    const fn = inlined(x, callbacks);
    if (fn === undefined) return x;
    const w = written(x as Expr & { op: 'call' }, fn, callbacks, c);
    if (w === undefined) return x;
    if (waits && w.result !== undefined) {
      const waiting = asWaitingLoop(c.fresh('_m'), w.before, w.result);
      before.push(...waiting.statements);
      return waiting.value;
    }
    before.push(...w.before);
    return w.result ?? VOID;
  };
  const shallow = mapStmtExpr(s, rewrite, (b) => b);
  const all = shallow.s === 'call' && shallow.expr === VOID ? before : [...before, shallow];
  return waits ? inTheUnit(st, all) : all;
}

const isSteadyHandle = (e: Expr): boolean => isMemoryName(e.type) && !isChosenHandle(e);

const VOID: Expr = { op: 'lit', type: { kind: 'void' }, value: 0 } as unknown as Expr;

function callsIn(s: Stmt, callbacks: ReadonlySet<FuncDecl>): boolean {
  let found = false;
  mapStmtExpr(s, (e) => {
    if (hasCall(e, callbacks)) found = true;
    return e;
  });
  return found;
}

function hasCall(e: Expr, callbacks: ReadonlySet<FuncDecl>): boolean {
  let found = false;
  const visit = (x: Expr): Expr => {
    if (inlined(x, callbacks) !== undefined) found = true;
    return mapChildren(x, visit);
  };
  visit(e);
  return found;
}

function firstCall(
  sts: readonly Stmt[],
  cond: Expr,
  callbacks: ReadonlySet<FuncDecl>,
): FuncDecl | undefined {
  let fn: FuncDecl | undefined;
  const visit = (x: Expr): Expr => {
    fn ??= inlined(x, callbacks);
    return mapChildren(x, visit);
  };
  for (const s of sts) mapStmtExpr(s, visit);
  visit(cond);
  return fn;
}

function written(
  call: Expr & { op: 'call' },
  fn: FuncDecl,
  callbacks: ReadonlySet<FuncDecl>,
  c: Ctx,
): { before: Stmt[]; result: Expr | undefined; declared: Map<string, Stmt> } | undefined {
  const whole = untilItDecides(fn, c.access);
  const last = whole[whole.length - 1];
  const tail = last?.s === 'return' ? last.expr : undefined;
  const lead = last?.s === 'return' ? whole.slice(0, -1) : whole;
  const fresh = c.fresh;
  if (lead.some(returns)) {
    c.gaps.push({ fn: fn.name, why: 'return', at: call.span });
    return undefined;
  }
  const assigned = assignedNames(fn.body);
  const subst = new Map<string, Expr>();
  const before: Stmt[] = [];
  const atCall: Stmt[] = [];
  const passed: string[] = [];
  const isName = (e: Expr): boolean =>
    e.op === 'varref' || e.op === 'param' || e.op === 'lit' || e.op === 'constref';
  const made = KERNEL_LOOPS.has(fn);
  const mayRun = call.args.map((a) => made && a.op !== 'lit' && !isReadAtCall(a));
  fn.params.forEach((p, k) => {
    const arg = call.args[k];
    if (arg === undefined) return;
    const live = isReadAtCall(arg);
    const steady = arg.op === 'lit' || live || isSteadyHandle(arg) || !mayRun.includes(true, k + 1);
    if (p.mode === 'inout' || (isName(arg) && steady && !assigned.has(p.name))) {
      subst.set(p.name, arg);
      if (arg.op === 'varref' && shownName(arg.name).startsWith('_') && !c.names.has(arg.name))
        c.names.set(arg.name, p.name);
      return;
    }
    const local = fresh(p.name);
    c.names.set(local, p.name);
    passed.push(local);
    const held: Stmt = assigned.has(p.name)
      ? { s: 'var', name: local, type: p.type, init: arg }
      : { s: 'let', name: local, expr: arg };
    (live ? atCall : before).push(inScope(held, c.scope));
    subst.set(p.name, { op: 'varref', type: p.type, name: local });
  });
  before.push(...atCall);
  const locals = new Map<string, string>();
  const declared = new Map<string, Stmt>();
  const collect = (sts: readonly Stmt[]): void => {
    for (const s of sts) {
      if (s.s === 'let' || s.s === 'var') {
        const to = fresh(made ? underscored(s.name) : s.name);
        if (!made) c.names.set(to, s.name);
        locals.set(s.name, to);
        if (sts === lead) declared.set(to, s);
      }
      if (s.s === 'if') {
        s.arms.forEach((a) => collect(a.body));
        if (s.elseBody !== undefined) collect(s.elseBody);
      } else if (s.s === 'for') {
        collect([s.init]);
        collect(s.body);
      } else if (s.s === 'switch') {
        s.cases.forEach((c) => collect(c.body));
        if (s.defaultBody !== undefined) collect(s.defaultBody);
      }
    }
  };
  collect(lead);
  const callee = new InlinedCallee(c.inlining, fn, subst, locals);
  const within: Ctx = made
    ? { ...c, site: call.span ?? c.site }
    : { ...c, scope: callee.scope(c.scope, c.site ?? call.span, passed) };
  const expr = (e: Expr): Expr => {
    const x = withRenamedTemps(mapChildren(e, expr), locals);
    if (x.op === 'param' && subst.has(x.name)) return readAsWritten(x, subst.get(x.name)!);
    if (x.op === 'varref' && locals.has(x.name)) return { ...x, name: locals.get(x.name)! };
    return x;
  };
  const at = KERNEL_LOOPS.has(fn) ? call.span : undefined;
  const stmt = (s: Stmt): Stmt => {
    const t0 = withRenamedTemps(mapStmtExpr(s, expr, stmt), locals);
    const spanned = at !== undefined && t0.span === undefined ? ({ ...t0, span: at } as Stmt) : t0;
    const t = callee.tag(spanned, within.scope);
    if ((t.s === 'let' || t.s === 'var') && locals.has(t.name))
      return { ...t, name: locals.get(t.name)! };
    if (t.s === 'for' && t.counted !== undefined && locals.has(t.counted.name))
      return { ...t, counted: { ...t.counted, name: locals.get(t.counted.name)! } };
    return t;
  };
  const body = lead.map(stmt);
  const handed = new Set(callbacks);
  if (KERNEL_LOOPS.has(fn))
    for (const c of calledIn(fn.body)) {
      handed.add(c);
      WRITTEN_IN.add(c);
    }
  before.push(...block(body, handed, within));
  const tailWaits = last !== undefined && clash(unitOfLast(fn.body), c.access);
  let result = tail === undefined ? undefined : expr(tail);
  if (result !== undefined && (tailWaits || hasCall(result, handed))) {
    const own: Stmt = { s: 'let', name: fresh('_r'), expr: result };
    const held = inScope(tailWaits ? besideInUnit(stmt(last!), own) : own, within.scope);
    const st = statement(held, handed, within, tailWaits);
    const lastSt = st[st.length - 1]!;
    if (lastSt.s === 'let' && unitOf(lastSt) === undefined) {
      before.push(...st.slice(0, -1));
      result = lastSt.expr;
    } else {
      before.push(...st);
      result = { op: 'varref', type: result.type, name: own.name };
    }
  }
  const declaredOut = new Map<string, Stmt>();
  for (const [name, s] of declared) declaredOut.set(name, s);
  return { before, result, declared: declaredOut };
}

const underscored = (name: string): string =>
  isMadeName(name) ? madeName(`_${shownName(name)}`) : `_${name}`;

function calledIn(body: readonly Stmt[]): FuncDecl[] {
  const out: FuncDecl[] = [];
  const visit = (x: Expr): Expr => {
    if (x.op === 'call' && x.declRef !== undefined) out.push(x.declRef);
    return mapChildren(x, visit);
  };
  const stmt = (s: Stmt): Stmt => mapStmtExpr(s, visit, stmt);
  body.forEach(stmt);
  return out;
}

function returns(s: Stmt): boolean {
  if (s.s === 'return') return true;
  if (s.s === 'if')
    return s.arms.some((a) => a.body.some(returns)) || (s.elseBody?.some(returns) ?? false);
  if (s.s === 'for') return s.body.some(returns);
  if (s.s === 'switch')
    return s.cases.some((c) => c.body.some(returns)) || (s.defaultBody?.some(returns) ?? false);
  return false;
}

function assignedNames(body: readonly Stmt[]): Set<string> {
  const out = new Set<string>();
  const root = (e: Expr): Expr => (e.op === 'index' || e.op === 'member' ? root(e.base) : e);
  const stmt = (s: Stmt): Stmt => {
    if (s.s === 'assign' || s.s === 'assignOp') {
      const r = root(s.target);
      if (r.op === 'param') out.add(r.name);
    }
    return mapStmtExpr(s, (e) => e, stmt);
  };
  body.forEach(stmt);
  return out;
}

function rename(s: Stmt, from: string, to: string): Stmt {
  const expr = (e: Expr): Expr => {
    const x = mapChildren(e, expr);
    return x.op === 'varref' && x.name === from ? { ...x, name: to } : x;
  };
  const stmt = (t: Stmt): Stmt => {
    const u = mapStmtExpr(t, expr, stmt);
    return (u.s === 'let' || u.s === 'var') && u.name === from ? { ...u, name: to } : u;
  };
  return stmt(s);
}
