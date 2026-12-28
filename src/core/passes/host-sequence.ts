import type { Expr, FuncDecl, ModuleDecl, ShaderType, Stmt } from '../ir/index.js';
import { stageOf } from '../ir/index.js';
import { eachExpr, eachStmtExpr, mapChildren } from '../ir/visit.js';
import { UnsupportedFeatureError } from '../backend.js';
import { callArgAccess } from './access.js';
import { callWrites, fnReads } from './effects.js';
import { hostWrites } from './effects/host-state.js';
import { hostCallCount, reachesHost, unmarkedHostCallCount } from './host-calls.js';
import {
  acts,
  directHostCall,
  discardingFns,
  hasEffect,
  keepsOperands,
  readsAny,
  type Order,
} from './host-sequence/order.js';
import { externVarsOf } from '../ir/host-functions.js';
import { freshTemp, namesVisibleIn, tempCounter, type TempCounter } from './fresh-names.js';
import { bodyHasRaw } from './opt/dce.js';

interface Cx extends Order {
  readonly m: ModuleDecl;
  readonly externVars: ReadonlySet<string>;
  readonly names: TempCounter;
}

interface Statement {
  readonly out: Stmt[];
  readonly written: ReadonlySet<string>;
  readonly orders: boolean;
  direct?: Expr | undefined;
  left: number;
}

const notSupported = (what: string): never => {
  throw new UnsupportedFeatureError(`${what} is not supported yet`);
};

const holdsValue = (t: ShaderType): boolean =>
  t.kind === 'scalar' ||
  t.kind === 'vec' ||
  t.kind === 'mat' ||
  t.kind === 'struct' ||
  t.kind === 'f64' ||
  t.kind === 'vec64' ||
  (t.kind === 'array' && t.size !== undefined);

const rootOf = (e: Expr): Expr => (e.op === 'member' || e.op === 'index' ? rootOf(e.base) : e);

function exprsOfStmt(s: Stmt): Expr[] {
  const out: Expr[] = [];
  eachStmtExpr(
    s,
    (e) => out.push(e),
    () => {},
  );
  return out;
}

const hostsIn = (cx: Cx, es: readonly Expr[]): number =>
  es.reduce((n, e) => n + hostCallCount(e, cx.writes), 0);

const unmarkedIn = (cx: Cx, es: readonly Expr[]): number =>
  es.reduce((n, e) => n + unmarkedHostCallCount(e, cx.writes), 0);

function bind(cx: Cx, st: Statement, value: Expr): Expr {
  const name = freshTemp('_hs', cx.names);
  st.out.push({ s: 'let', name, expr: value });
  return { op: 'varref', type: value.type, name };
}

function place(cx: Cx, st: Statement, e: Expr): Expr {
  if (e.op === 'member') return { ...e, base: place(cx, st, e.base) };
  if (e.op === 'index')
    return { ...e, base: place(cx, st, e.base), idx: value(cx, st, e.idx, false) };
  return e.op === 'varref' || e.op === 'param' || e.op === 'externref'
    ? e
    : value(cx, st, e, false);
}

const writesThrough = (cx: Cx, call: Expr & { op: 'call' }, at: number): boolean =>
  cx.m.funcs.find((f) => f.name === call.fn)?.params[at]?.mode === 'inout' ||
  (!reachesHost(call.fn, cx.writes) && callArgAccess(call, at) !== 'value');

function choose(
  cx: Cx,
  st: Statement,
  type: ShaderType,
  init: Expr | undefined,
  build: (slot: Expr, assign: (value: Expr) => Stmt[]) => Stmt,
): Expr {
  const name = freshTemp('_hs', cx.names);
  const slot: Expr = { op: 'varref', type, name };
  st.out.push({ s: 'var', name, type, ...(init === undefined ? {} : { init }) });
  st.out.push(build(slot, (v) => statement(cx, { s: 'assign', target: slot, expr: v })));
  return slot;
}

function conditional(cx: Cx, st: Statement, e: Expr): Expr | undefined {
  if (e.op === 'logical' && (hostsIn(cx, [e.b]) > 0 || acts(cx, e.b))) {
    const a = value(cx, st, e.a, false);
    st.left -= hostsIn(cx, [e.b]);
    return choose(cx, st, e.type, a, (slot, assign) => ({
      s: 'if',
      arms: [
        {
          cond:
            e.lop === '&&'
              ? slot
              : {
                  op: 'compare',
                  type: e.type,
                  cop: '==',
                  a: slot,
                  b: { op: 'lit', type: e.type, value: false },
                },
          body: assign(e.b),
        },
      ],
    }));
  }
  if (e.op === 'select' && e.cond.type.kind === 'scalar') {
    if (hostsIn(cx, [e.ifTrue, e.ifFalse]) === 0 && !acts(cx, e.ifTrue) && !acts(cx, e.ifFalse))
      return undefined;
    const cond = value(cx, st, e.cond, false);
    st.left -= hostsIn(cx, [e.ifTrue, e.ifFalse]);
    return choose(cx, st, e.type, undefined, (_slot, assign) => ({
      s: 'if',
      arms: [{ cond, body: assign(e.ifTrue) }],
      elseBody: assign(e.ifFalse),
    }));
  }
  if (e.op === 'matchExpr') {
    const arms = [...e.cases.map(([, v]) => v), e.default];
    if (hostsIn(cx, arms) === 0 && !arms.some((a) => acts(cx, a))) return undefined;
    const on = value(cx, st, e.scrutinee, false);
    st.left -= hostsIn(cx, arms);
    const kind = on.type.kind === 'scalar' ? on.type.scalar : undefined;
    const scrut: Expr =
      kind === 'i32' || kind === 'u32'
        ? on
        : { op: 'call', type: { kind: 'scalar', scalar: 'i32' }, fn: 'i32', args: [on] };
    return choose(cx, st, e.type, undefined, (_slot, assign) => ({
      s: 'switch',
      scrut,
      cases: e.cases.map(([n, v]) => ({ values: [n], body: assign(v) })),
      defaultBody: assign(e.default),
    }));
  }
  return undefined;
}

function value(cx: Cx, st: Statement, e: Expr, root: boolean): Expr {
  if (st.left === 0) return e;
  if (e === st.direct) {
    st.left -= 1;
    return e;
  }
  const chosen = conditional(cx, st, e);
  if (chosen !== undefined) return chosen;
  let out: Expr;
  if (e.op === 'member' || e.op === 'index') {
    const base = rootOf(e);
    out = place(cx, st, e);
    if (base.op === 'call' || base.op === 'construct') return out;
  } else if (e.op === 'call') {
    out = {
      ...e,
      args: e.args.map((a, i) =>
        writesThrough(cx, e, i) ? place(cx, st, a) : value(cx, st, a, false),
      ),
    };
  } else if (e.op === 'logical') {
    out = { ...e, a: value(cx, st, e.a, false) };
  } else {
    out = mapChildren(e, (c) => value(cx, st, c, false));
  }
  if (out.op === 'call' && reachesHost(out.fn, cx.writes)) {
    st.left -= 1;
    return root || out.type.kind === 'void' ? out : bind(cx, st, out);
  }
  const reads =
    out.op === 'externref' ||
    out.op === 'varref' ||
    out.op === 'param' ||
    out.op === 'call' ||
    out.op === 'member' ||
    out.op === 'index' ||
    out.op === 'select' ||
    out.op === 'logical' ||
    out.op === 'matchExpr';
  return !root &&
    st.orders &&
    st.left > 0 &&
    reads &&
    holdsValue(out.type) &&
    hasEffect(cx, st.written, out)
    ? bind(cx, st, out)
    : out;
}

function header(cx: Cx, st: Statement, s: Stmt): Stmt {
  switch (s.s) {
    case 'let':
      return { ...s, expr: value(cx, st, s.expr, true) };
    case 'var':
      return s.init === undefined ? s : { ...s, init: value(cx, st, s.init, true) };
    case 'assign':
    case 'assignOp': {
      const base = rootOf(s.target);
      if (base.op !== 'varref' && base.op !== 'param' && hostsIn(cx, [base]) > 0)
        notSupported("Assigning into the result of a host function's call");
      const target = place(cx, st, s.target);
      if (s.s === 'assignOp' && !keepsOperands(s.bop, target.type)) st.direct = undefined;
      const own = base.op === 'varref' || base.op === 'param' ? base.name : undefined;
      const moves = own !== undefined && (st.written.has(own) || cx.shared.has(own));
      if (s.s === 'assignOp' && st.left > 0 && moves) {
        const a = bind(cx, st, target);
        const b = value(cx, st, s.expr, false);
        return { s: 'assign', target, expr: { op: 'binop', type: target.type, bop: s.bop, a, b } };
      }
      return { ...s, target, expr: value(cx, st, s.expr, s.s === 'assign') };
    }
    case 'call':
      return { ...s, expr: value(cx, st, s.expr, true) };
    case 'return':
      return s.expr === undefined ? s : { ...s, expr: value(cx, st, s.expr, true) };
    case 'switch':
      return { ...s, scrut: value(cx, st, s.scrut, false) };
    default:
      return s;
  }
}

function open(cx: Cx, es: readonly Expr[]): Statement {
  const written = new Set<string>();
  for (const e of es)
    eachExpr(e, (x) => {
      if (x.op === 'call') for (const n of callWrites(x, cx.writes)) written.add(n);
    });
  const left = hostsIn(cx, es);
  const orders = written.size > 0 || unmarkedIn(cx, es) > 0;
  const st: Statement = { out: [], written, orders, left };
  if (left === 1) st.direct = es.map((e) => directHostCall(cx, written, e)).find(Boolean);
  return st;
}

function ifChain(cx: Cx, s: Stmt & { s: 'if' }): Stmt[] {
  const later = s.arms.findIndex(
    (a, i) =>
      i > 0 &&
      (hostsIn(cx, [a.cond]) > 0 ||
        (s.arms.slice(0, i).some((b) => hostsIn(cx, [b.cond]) > 0) &&
          (acts(cx, a.cond) || readsAny(cx, a.cond, cx.externVars)))),
  );
  if (later > 0) {
    const rest = ifChain(cx, { ...s, arms: s.arms.slice(later) });
    return ifChain(cx, { ...s, arms: s.arms.slice(0, later), elseBody: rest });
  }
  const [first, ...others] = s.arms;
  if (first === undefined) return [s];
  const st = open(cx, [first.cond]);
  const cond = value(cx, st, first.cond, true);
  return [
    ...st.out,
    {
      ...s,
      arms: [{ ...first, cond }, ...others].map((a) => ({ ...a, body: block(cx, a.body) })),
      elseBody: s.elseBody && block(cx, s.elseBody),
    },
  ];
}

function keepsCondition(cx: Cx, cond: Expr): boolean {
  if (cond.op !== 'compare' || hostsIn(cx, [cond]) !== 1) return false;
  const [call, other] = hostsIn(cx, [cond.a]) > 0 ? [cond.a, cond.b] : [cond.b, cond.a];
  return (
    call.op === 'call' &&
    directHostCall(cx, new Set(), call) !== undefined &&
    !acts(cx, other) &&
    !readsAny(cx, other, cx.externVars)
  );
}

function statement(cx: Cx, s: Stmt): Stmt[] {
  if (s.s === 'if') return ifChain(cx, s);
  if (s.s === 'for') {
    if (unmarkedIn(cx, [s.cond]) > 0 && !keepsCondition(cx, s.cond))
      notSupported("A host function's call in this place of a loop condition");
    if (unmarkedIn(cx, exprsOfStmt(s.update)) > 0)
      notSupported("A host function's call in a loop update");
    const before = statement(cx, s.init);
    const init = before.pop()!;
    return [...before, { ...s, init, body: block(cx, s.body) }];
  }
  const st = open(cx, exprsOfStmt(s));
  const own = header(cx, st, s);
  if (own.s !== 'switch') return [...st.out, own];
  return [
    ...st.out,
    {
      ...own,
      cases: own.cases.map((c) => ({ ...c, body: block(cx, c.body) })),
      defaultBody: own.defaultBody && block(cx, own.defaultBody),
    },
  ];
}

const block = (cx: Cx, body: readonly Stmt[]): Stmt[] => body.flatMap((s) => statement(cx, s));

export function sequenceHostCalls(m: ModuleDecl): ModuleDecl {
  const writes = hostWrites(m);
  if (writes === undefined) return m;
  const reads = fnReads(m);
  const discarding = discardingFns(m);
  const externVars = new Set(externVarsOf(m).map((v) => v.name));
  const shared = new Set<string>([
    ...externVars,
    ...(m.vars ?? []).map((v) => v.name),
    ...m.bindings.filter((b) => b.access === 'read_write').map((b) => b.name),
  ]);
  const funcs = m.funcs.map((f): FuncDecl => {
    if (!reachesHost(f.name, writes)) return f;
    if (bodyHasRaw(f.body))
      notSupported("A raw statement in a function that reaches a host function's call");
    const taken = namesVisibleIn(m, f);
    const cx: Cx = {
      m,
      externVars,
      writes,
      reads,
      discarding,
      shared,
      stage: stageOf(f),
      names: tempCounter(['_hs'], taken, taken),
    };
    return { ...f, body: block(cx, f.body) };
  });
  return { ...m, funcs };
}
