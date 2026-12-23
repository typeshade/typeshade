import type { Expr, FuncDecl, ModuleDecl, ShaderType, Stmt } from '../ir/index.js';
import { eachExpr, eachStmtExpr, mapChildren } from '../ir/visit.js';
import { UnsupportedFeatureError } from '../backend.js';
import { callArgAccess } from './access.js';
import {
  callWrites,
  EFFECTFUL_INTRINSICS,
  fnReads,
  hostCallCount,
  hostWrites,
  reachesHost,
  type FnReads,
  type FnWrites,
} from './effects.js';
import { externVarsOf } from '../ir/host-functions.js';
import { freshTemp, namesVisibleIn, tempCounter, type TempCounter } from './fresh-names.js';
import { bodyHasRaw } from './opt/dce.js';

interface Cx {
  readonly m: ModuleDecl;
  readonly writes: FnWrites;
  readonly reads: FnReads;
  readonly discarding: ReadonlySet<string>;
  readonly shared: ReadonlySet<string>;
  readonly names: TempCounter;
}

interface Statement {
  readonly out: Stmt[];
  readonly written: ReadonlySet<string>;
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

function orderMatters(cx: Cx, st: Statement, fn: string): boolean {
  if (EFFECTFUL_INTRINSICS.has(fn) || cx.discarding.has(fn)) return true;
  if ((cx.writes.get(fn)?.size ?? 0) > 0) return true;
  return [...(cx.reads.get(fn) ?? [])].some((n) => cx.shared.has(n) || st.written.has(n));
}

function discardingFns(m: ModuleDecl): ReadonlySet<string> {
  const out = new Set<string>();
  const holds = (s: Stmt): boolean => {
    let found = s.s === 'discard' || s.s === 'raw';
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          if (x.op === 'call' && out.has(x.fn)) found = true;
        }),
      (inner) => {
        found = holds(inner) || found;
      },
    );
    return found;
  };
  let grew = true;
  while (grew) {
    grew = false;
    for (const f of m.funcs)
      if (!out.has(f.name) && f.body.some(holds)) {
        out.add(f.name);
        grew = true;
      }
  }
  return out;
}

function hasEffect(cx: Cx, st: Statement, e: Expr): boolean {
  let found = false;
  eachExpr(e, (x) => {
    if (x.op === 'externref') found = true;
    else if (x.op === 'call') found ||= orderMatters(cx, st, x.fn);
    else if (x.op === 'varref' || x.op === 'param')
      found ||= cx.shared.has(x.name) || st.written.has(x.name);
  });
  return found;
}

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
  if (e.op === 'logical' && hostsIn(cx, [e.b]) > 0) {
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
    if (hostsIn(cx, [e.ifTrue, e.ifFalse]) === 0) return undefined;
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
    if (hostsIn(cx, arms) === 0) return undefined;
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
  return !root && st.left > 0 && reads && holdsValue(out.type) && hasEffect(cx, st, out)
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
  return { out: [], written, left: hostsIn(cx, es) };
}

function ifChain(cx: Cx, s: Stmt & { s: 'if' }): Stmt[] {
  const later = s.arms.findIndex((a, i) => i > 0 && hostsIn(cx, [a.cond]) > 0);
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

function statement(cx: Cx, s: Stmt): Stmt[] {
  if (s.s === 'if') return ifChain(cx, s);
  if (s.s === 'for') {
    if (hostsIn(cx, [s.cond, ...exprsOfStmt(s.update)]) > 0)
      notSupported("A host function's call in a loop condition or a loop update");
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
  const shared = new Set<string>([
    ...externVarsOf(m).map((v) => v.name),
    ...(m.vars ?? []).map((v) => v.name),
    ...m.bindings.filter((b) => b.access === 'read_write').map((b) => b.name),
  ]);
  const funcs = m.funcs.map((f): FuncDecl => {
    if (bodyHasRaw(f.body) || !reachesHost(f.name, writes)) return f;
    const taken = namesVisibleIn(m, f);
    const cx: Cx = {
      m,
      writes,
      reads,
      discarding,
      shared,
      names: tempCounter(['_hs'], taken, taken),
    };
    return { ...f, body: block(cx, f.body) };
  });
  return { ...m, funcs };
}
