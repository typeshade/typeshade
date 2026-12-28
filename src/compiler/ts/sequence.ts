import type { SourceFile } from 'typescript/ast'; // Implements: Rule 7.9 (docs/language-design.md; traced in reqs/).
import type { Expr, ModuleDecl, Stmt } from '../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import type { OnePlace } from './sequence/given-back.js';
import { isOrderedSelect, stripOrdered } from './sequence/ordered-select.js';
import { isLateDefault, runWithNext, stripMoved, unitOf } from './sequence/moved.js';
import { stripOrigins } from './function-values/identity/origin.js';
import {
  argumentsOf,
  holdsAnOldObject,
  indexParts,
  refuseReplacedTarget,
  refuseReplacedWork,
  type Child,
} from './sequence/arguments.js';
import { afterItsOperands, heldAcross, runMoved, waitForMoved } from './sequence/run-moved.js';
import { runRemaining } from './sequence/run-remaining.js';
import { lanesAfter, type Lane } from './sequence/lanes.js';
import { acts, pendingIn, pendingInAll, writesAfterEach } from './sequence/pending.js';
import { factsOf, passStateOf } from './sequence/pass-state.js';
import {
  NONE,
  writesOf,
  hasWrite,
  writesIn,
  readsAny,
  isPlace,
  type Call,
  type Fn,
} from './sequence/writes.js';
import { fresh, bind, keepObject, noteNames, same } from './sequence/names.js';
import { runsTheRight } from './sequence/short-circuit.js';
import { chosenInto, runsInAnArm } from './sequence/match-arms.js';
import {
  choiceFor,
  nameChainBranches,
  quietChoices,
  writtenAs,
} from './sequence/receiver-choice.js';
import { seqLoop } from './sequence/ordered-loop.js';

export function sequenceEffects(
  m: ModuleDecl,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Fn['built'] {
  const built: Fn['built'] = new Map();
  const shared = { ...factsOf(m), built, sourceFile, diagnostics };
  for (const f of m.funcs) {
    const fn = passStateOf(m, f, shared, (s, out) => seqStmt(s, out, fn));
    (f as { body: readonly Stmt[] }).body = quietChoices(f.body, fn);
    if (!f.body.some((s) => unitOf(s) !== undefined || acts(s, fn))) continue;
    for (const s of f.body) noteNames(s, fn.taken);
    const body = seqBody(f.body, fn);
    if (body !== f.body) (f as { body: readonly Stmt[] }).body = body;
  }
  stripOrdered(m);
  nameChainBranches(m.funcs, built);
  stripMoved(m.funcs);
  stripOrigins(m.funcs);
  return built;
}

function seqList(
  children: readonly Child[],
  out: Stmt[],
  fn: Fn,
  after: ReadonlySet<string> = NONE,
): Expr[] {
  const later = writesAfterEach(
    children.map((c) => c.expr),
    after,
    fn,
  );
  return children.map((c, i) => {
    if (c.keptObject) return keepObject(seqPlace(c.expr, out, fn, NONE), out, fn);
    if (c.givenBack) return seqGivenBack(c, c.givenBack, later[i]!, out, fn);
    if (c.place) return seqPlace(c.expr, out, fn, later[i]!);
    let r = seqExpr(c.expr, out, false, fn);
    if (!c.live && readsAny(r, later[i]!, fn)) r = bind(r, out, fn);
    return r;
  });
}

function seqArguments(call: Call, out: Stmt[], fn: Fn): Expr[] {
  const children = argumentsOf(call, fn);
  if (!call.args.some(isLateDefault)) return seqList(children, out, fn);
  const early = seqList(
    children.map((c) =>
      isLateDefault(c.expr) && c.expr.op === 'select' && c.expr.cond.op === 'member'
        ? { expr: c.expr.cond.base }
        : c,
    ),
    out,
    fn,
  );
  return children.map(({ expr }, i) => {
    if (!isLateDefault(expr) || expr.op !== 'select' || expr.cond.op !== 'member') return early[i]!;
    const from = expr.cond.base;
    const held = (x: Expr): Expr =>
      x.op === 'member' && (x.base === from || isPlace(from)) ? { ...x, base: early[i]! } : x;
    const late = { ...expr, cond: held(expr.cond), ifTrue: held(expr.ifTrue) };
    return seqExpr(late, out, false, fn);
  });
}

function seqGivenBack(
  { expr }: Child,
  { place, runOn }: OnePlace,
  later: ReadonlySet<string>,
  out: Stmt[],
  fn: Fn,
): Expr {
  const after = new Set([...later, ...writesIn(expr, fn)]);
  return runOn(seqPlace(place, out, fn, after), (call) => void seqExpr(call, out, false, fn));
}

function seqPlace(p: Expr, out: Stmt[], fn: Fn, after: ReadonlySet<string>): Expr {
  if (p.op === 'construct') {
    const [object, ...rest] = p.args;
    return object ? { ...p, args: [seqPlace(object, out, fn, after), ...rest] } : p;
  }
  if (p.op === 'select') {
    const asked = seqExpr(p.cond, out, false, fn);
    const cond = readsAny(asked, after, fn) ? bind(asked, out, fn) : asked;
    const [ifTrue, ifFalse] = [p.ifTrue, p.ifFalse].map((arm) => seqPlace(arm, out, fn, after));
    return { ...p, cond, ifTrue: ifTrue!, ifFalse: ifFalse! };
  }
  const idxs: Expr[] = [];
  const collect = (e: Expr): void => {
    if (e.op === 'member') collect(e.base);
    else if (e.op === 'index') {
      collect(e.base);
      idxs.push(e.idx);
    } else if (e.op === 'varref') runMoved([e.name], out, fn);
  };
  collect(p);
  if (idxs.length === 0) return p;
  const next = seqList(
    idxs.map((expr) => ({ expr })),
    out,
    fn,
    after,
  );
  let k = 0;
  const rebuild = (e: Expr): Expr => {
    if (e.op === 'member') {
      const base = rebuild(e.base);
      return base === e.base ? e : { ...e, base };
    }
    if (e.op === 'index') {
      const base = rebuild(e.base);
      const idx = next[k++]!;
      return base === e.base && idx === e.idx ? e : { ...e, base, idx };
    }
    return e;
  };
  return rebuild(p);
}

function seqExpr(e: Expr, out: Stmt[], whole: boolean, fn: Fn): Expr {
  if (!hasWrite(e, fn) && pendingIn(e, fn).length === 0) return e;
  if (whole) return seqNode(e, out, true, fn);
  let done = fn.done.get(out);
  if (done === undefined) fn.done.set(out, (done = new Map()));
  const hit = done.get(e);
  if (hit !== undefined) return hit;
  const r = seqNode(e, out, false, fn);
  done.set(e, r);
  return r;
}

function seqNode(node: Expr, out: Stmt[], whole: boolean, fn: Fn): Expr {
  const e = afterItsOperands(node, out, fn);
  switch (e.op) {
    case 'varref':
      runMoved([e.name], out, fn);
      return e;
    case 'call': {
      refuseReplacedWork(e, fn);
      const args = seqArguments(e, out, fn);
      const call: Call = same(args, e.args) ? e : { ...e, args };
      if (whole || writesOf(e, fn).size === 0) return call;
      return bind(call, out, fn);
    }
    case 'binop':
    case 'compare': {
      const [a, b] = seqList([{ expr: e.a }, { expr: e.b }], out, fn);
      return a === e.a && b === e.b ? e : { ...e, a: a!, b: b! };
    }
    case 'unop': {
      const [a] = seqList([{ expr: e.a }], out, fn);
      return a === e.a ? e : { ...e, a: a! };
    }
    case 'construct': {
      const choice = choiceFor(e, fn);
      if (choice !== undefined) return seqExpr(choice, out, whole, fn);
      const args = seqList(
        e.args.map((expr) => ({ expr })),
        out,
        fn,
      );
      return same(args, e.args) ? e : { ...e, args };
    }
    case 'member': {
      if (isPlace(e) && !holdsAnOldObject(e, fn)) return seqPlace(e, out, fn, NONE);
      const [base] = seqList([{ expr: e.base }], out, fn);
      return base === e.base ? e : { ...e, base: base! };
    }
    case 'index': {
      if (isPlace(e) && !holdsAnOldObject(e, fn)) return seqPlace(e, out, fn, NONE);
      const [base, idx] = seqList(indexParts(e, fn), out, fn);
      return base === e.base && idx === e.idx ? e : { ...e, base: base!, idx: idx! };
    }
    case 'logical': {
      const a = heldAcross(seqExpr(e.a, out, false, fn), pendingIn(e.b, fn), out, fn);
      if (!hasWrite(e.b, fn)) return a === e.a ? e : { ...e, a };
      const name = fresh(fn);
      out.push({ s: 'var', name, type: e.type, init: a });
      const t: Expr = { op: 'varref', type: e.type, name };
      const body: Stmt[] = [];
      assignInto(t, e.b, body, fn);
      const cond = runsTheRight(e.lop, t);
      const branch: Stmt = { s: 'if', arms: [{ cond, body }] };
      fn.built.set(branch, 'short-circuit');
      out.push(branch);
      return t;
    }
    case 'select': {
      if (isOrderedSelect(e) || e.cond.type.kind === 'vec') {
        const [ifFalse, ifTrue, cond] = seqList(
          [{ expr: e.ifFalse }, { expr: e.ifTrue }, { expr: e.cond }],
          out,
          fn,
        );
        return cond === e.cond && ifTrue === e.ifTrue && ifFalse === e.ifFalse
          ? e
          : { ...e, cond: cond!, ifTrue: ifTrue!, ifFalse: ifFalse! };
      }
      const asked = seqExpr(e.cond, out, false, fn);
      const arms = [...pendingIn(e.ifTrue, fn), ...pendingIn(e.ifFalse, fn)];
      const cond = heldAcross(asked, arms, out, fn);
      if (!hasWrite(e.ifTrue, fn) && !hasWrite(e.ifFalse, fn)) {
        return cond === e.cond ? e : { ...e, cond };
      }
      const name = fresh(fn);
      out.push({ s: 'var', name, type: e.type });
      const t: Expr = { op: 'varref', type: e.type, name };
      const then: Stmt[] = [];
      const otherwise: Stmt[] = [];
      assignInto(t, e.ifTrue, then, fn);
      assignInto(t, e.ifFalse, otherwise, fn);
      const branch: Stmt = { s: 'if', arms: [{ cond, body: then }], elseBody: otherwise };
      fn.built.set(branch, writtenAs(e));
      out.push(branch);
      return t;
    }
    case 'matchExpr': {
      const read = seqExpr(e.scrutinee, out, false, fn);
      const arms = [...e.cases.map(([, v]) => v), e.default].flatMap((v) => pendingIn(v, fn));
      const scrutinee = heldAcross(read, arms, out, fn);
      if (runsInAnArm(e, fn)) return chosenInto({ ...e, scrutinee }, out, fn);
      return scrutinee === e.scrutinee ? e : { ...e, scrutinee };
    }
    default:
      return e;
  }
}

function assignInto(t: Expr, e: Expr, out: Stmt[], fn: Fn): void {
  const expr = seqExpr(e, out, true, fn);
  const span = expr.op === 'call' ? expr.span : undefined;
  out.push(
    span !== undefined ? { s: 'assign', target: t, expr, span } : { s: 'assign', target: t, expr },
  );
}

function seqBody(body: readonly Stmt[], fn: Fn): readonly Stmt[] {
  if (!body.some((s) => unitOf(s) !== undefined || acts(s, fn))) return body;
  const out: Stmt[] = [];
  for (let i = 0; i < body.length;) {
    let end = i + 1;
    while (end < body.length && runWithNext(body[end - 1]!, body[end]!)) end++;
    seqUnit(body.slice(i, end), out, fn);
    i = end;
  }
  return out.length === body.length && out.every((s, i) => s === body[i]) ? body : out;
}

function seqUnit(run: readonly Stmt[], out: Stmt[], fn: Fn): void {
  const owners = waitForMoved(run, out, fn);
  for (let i = 0; i < owners.length; i++) {
    const lanes = lanesAfter(owners, i);
    if (lanes.length > 0) seqLanes(owners[i]!, lanes, out, fn);
    else seqStmt(owners[i]!, out, fn);
    i += lanes.length;
  }
  runRemaining(run, out, fn);
}

function seqLanes(snapshot: Stmt, lanes: readonly Lane[], out: Stmt[], fn: Fn): void {
  const place = lanes[0]!.target;
  if (snapshot.s !== 'let' || !isPlace(place) || !acts(snapshot, fn)) {
    for (const s of [snapshot, ...lanes]) seqStmt(s, out, fn);
    return;
  }
  const [after] = writesAfterEach([place, snapshot.expr], NONE, fn);
  const held = seqPlace(place, out, fn, after!);
  seqStmt(snapshot, out, fn);
  if (held === place || held.op !== 'member') out.push(...lanes);
  else for (const s of lanes) out.push({ ...s, target: { ...s.target, base: held.base } as Expr });
}

function seqStmt(s: Stmt, out: Stmt[], fn: Fn): void {
  if (!acts(s, fn)) {
    out.push(s);
    return;
  }
  const outer = fn.done;
  fn.done = new WeakMap();
  try {
    seqStmtIn(s, out, fn);
  } finally {
    fn.done = outer;
  }
}

function seqTarget(p: Expr, out: Stmt[], fn: Fn, after: ReadonlySet<string>): Expr {
  if (isPlace(p)) return seqPlace(p, out, fn, after);
  runMoved(pendingIn(p, fn), out, fn);
  return p;
}

function seqStmtIn(s: Stmt, out: Stmt[], fn: Fn): void {
  switch (s.s) {
    case 'let':
    case 'call': {
      const expr = seqExpr(s.expr, out, true, fn);
      out.push(expr === s.expr ? s : { ...s, expr });
      return;
    }
    case 'var': {
      const init = seqExpr(s.init!, out, true, fn);
      out.push(init === s.init ? s : { ...s, init });
      return;
    }
    case 'return': {
      const expr = seqExpr(s.expr!, out, true, fn);
      out.push(expr === s.expr ? s : { ...s, expr });
      return;
    }
    case 'assign': {
      refuseReplacedTarget(s, fn);
      const [later] = writesAfterEach([s.target, s.expr], NONE, fn);
      const target = seqTarget(s.target, out, fn, later!);
      const expr = seqExpr(s.expr, out, true, fn);
      out.push(target === s.target && expr === s.expr ? s : { ...s, target, expr });
      return;
    }
    case 'assignOp': {
      const [later] = writesAfterEach([s.target, s.expr], NONE, fn);
      const target = seqTarget(s.target, out, fn, later!);
      if (readsAny(target, later!, fn)) {
        const old = bind(target, out, fn);
        const expr = seqExpr(s.expr, out, true, fn);
        const value: Expr = { op: 'binop', type: target.type, bop: s.bop, a: old, b: expr };
        out.push(
          s.span !== undefined
            ? { s: 'assign', target, expr: value, span: s.span }
            : { s: 'assign', target, expr: value },
        );
        return;
      }
      const expr = seqExpr(s.expr, out, true, fn);
      out.push(target === s.target && expr === s.expr ? s : { ...s, target, expr });
      return;
    }
    case 'if': {
      const [first, ...rest] = s.arms;
      if (first === undefined) {
        out.push(s);
        return;
      }
      const bodies = [first, ...rest].flatMap((a) => pendingInAll(a.body, fn));
      const inside = [...bodies, ...pendingInAll(s.elseBody ?? [], fn)];
      const cond = heldAcross(seqExpr(first.cond, out, true, fn), inside, out, fn);
      const arms: { cond: Expr; body: readonly Stmt[] }[] = [
        { cond, body: seqBody(first.body, fn) },
      ];
      for (const [k, arm] of rest.entries()) {
        if (hasWrite(arm.cond, fn) || pendingIn(arm.cond, fn).length > 0) {
          const elseBody: Stmt[] = [];
          const tail: Stmt =
            s.elseBody !== undefined
              ? { s: 'if', arms: rest.slice(k), elseBody: s.elseBody }
              : { s: 'if', arms: rest.slice(k) };
          seqStmt(tail, elseBody, fn);
          out.push({ ...s, arms, elseBody });
          return;
        }
        arms.push({ cond: arm.cond, body: seqBody(arm.body, fn) });
      }
      out.push(
        s.elseBody !== undefined
          ? { ...s, arms, elseBody: seqBody(s.elseBody, fn) }
          : { ...s, arms },
      );
      return;
    }
    case 'for': {
      seqLoop(s, (body) => seqBody(body, fn), out, fn);
      return;
    }
    case 'switch': {
      const inside = pendingInAll(
        [...s.cases.flatMap((c) => c.body), ...(s.defaultBody ?? [])],
        fn,
      );
      const scrut = heldAcross(seqExpr(s.scrut, out, true, fn), inside, out, fn);
      const cases = s.cases.map((c) => ({ values: c.values, body: seqBody(c.body, fn) }));
      out.push(
        s.defaultBody !== undefined
          ? { ...s, scrut, cases, defaultBody: seqBody(s.defaultBody, fn) }
          : { ...s, scrut, cases },
      );
      return;
    }
    default:
      out.push(s);
  }
}
