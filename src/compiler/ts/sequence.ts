import type { SourceFile } from 'typescript/ast'; // Implements: Rule 7.9 (docs/language-design.md; traced in reqs/).
import type { Expr, ModuleDecl, Stmt } from '../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { stripOrdered } from './sequence/ordered-select.js';
export { settleWrittenForms } from './sequence/written-branch.js';
import { continuingItsIf } from './sequence/written-branch.js';
import { runWithNext, unitOf } from './sequence/moved.js';
import { moveFactsOf, settleMoves } from './sequence/settle-moves.js';
import { undoMoves } from './sequence/undo-moves.js';
import { heldAcross, runMoved, waitForMoved } from './sequence/run-moved.js';
import { runRemaining } from './sequence/run-remaining.js';
import { lanesAfter, type Lane } from './sequence/lanes.js';
import { acts, pendingIn, pendingInAll, writesAfterEach } from './sequence/pending.js';
import { factsOf, passStateOf } from './sequence/pass-state.js';
import { NONE, hasEffect, readsAny, isPlace, type Fn } from './sequence/writes.js';
import { bind, noteNames } from './sequence/names.js';
import { readsAnOldValue } from './sequence/old-reads.js';
import { quietChoices } from './sequence/receiver-choice.js';
import { seqLoop } from './sequence/ordered-loop.js';
import { seqExpr, seqPlace } from './sequence/expressions.js';

export function sequenceEffects(
  m: ModuleDecl,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Fn['built'] {
  const built: Fn['built'] = new Map();
  const shared = { ...factsOf(m), built, sourceFile, diagnostics };
  const moveFacts = moveFactsOf(m);
  for (const f of m.funcs) {
    const fn = passStateOf(m, f, shared, (s, out) => seqStmt(s, out, fn));
    (f as { body: readonly Stmt[] }).body = quietChoices(undoMoves(f.body, moveFacts(fn)), fn);
    if (!f.body.some((s) => unitOf(s) !== undefined || acts(s, fn))) continue;
    for (const s of f.body) noteNames(s, fn.taken);
    const body = seqBody(f.body, fn);
    if (body !== f.body) (f as { body: readonly Stmt[] }).body = body;
  }
  stripOrdered(m);
  settleMoves(m, built);
  return built;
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
      const [later] = writesAfterEach([s.target, s.expr], NONE, fn);
      const target = seqTarget(s.target, out, fn, later!);
      const expr = seqExpr(s.expr, out, true, fn);
      out.push(target === s.target && expr === s.expr ? s : { ...s, target, expr });
      return;
    }
    case 'assignOp': {
      const [later] = writesAfterEach([s.target, s.expr], NONE, fn);
      const read = readsAnOldValue(s.target, fn) ? seqExpr(s.target, out, false, fn) : undefined;
      const early = read && bind(read, out, fn);
      const target = seqTarget(s.target, out, fn, later!);
      if (early !== undefined || readsAny(target, later!, fn)) {
        const old = early ?? bind(target, out, fn);
        const expr = seqExpr(s.expr, out, true, fn);
        const value: Expr = { op: 'binop', type: target.type, bop: s.bop, a: old, b: expr };
        const { bop: _, ...rest } = s;
        out.push({ ...rest, s: 'assign', target, expr: value });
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
        if (hasEffect(arm.cond, fn) || pendingIn(arm.cond, fn).length > 0) {
          const elseBody: Stmt[] = [];
          const tail: Stmt =
            s.elseBody !== undefined
              ? { s: 'if', arms: rest.slice(k), elseBody: s.elseBody }
              : { s: 'if', arms: rest.slice(k) };
          seqStmt(continuingItsIf(tail), elseBody, fn);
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
