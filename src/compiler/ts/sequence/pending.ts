import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { targetRoot } from '../../../core/passes/effects.js';
import { holdsUnit, movedTempOf, runsFirst, staysInItsArm, unitOf } from './moved.js';
import { effectsIn, hasEffect, runsOutOfOrder, stmtWriteNames, type Fn } from './writes.js';
import { holdsLateStep } from './late-step.js';

export interface Moved {
  readonly name: string;
  readonly unit: string | undefined;
  readonly statements: Stmt[];
  readonly writes: ReadonlySet<string>;
  readonly reads: ReadonlySet<string>;
  referenced: boolean;
  shared: boolean;
}

function namesIn(e: Expr, visit: (name: string) => void): void {
  eachExpr(e, (x) => {
    runsFirst(x).forEach(visit);
    if (x.op === 'varref') visit(x.name);
  });
}

function eachReadOf(s: Stmt, visit: (name: string) => void): void {
  const read = (e: Expr): void =>
    eachExpr(e, (x) => {
      if (x.op === 'varref') visit(x.name);
    });
  eachStmtExpr(s, read, (b) => eachReadOf(b, visit));
}

function namesOfStmt(s: Stmt): Set<string> {
  const names = new Set<string>();
  eachStmtExpr(s, (e) => namesIn(e, (n) => names.add(n)));
  return names;
}

function storedIn(s: Stmt, names: Set<string>): void {
  if (s.s === 'assign' || s.s === 'assignOp') {
    const root = targetRoot(s.target);
    if (root.op === 'varref' || root.op === 'param') names.add(root.name);
  }
  eachStmtExpr(
    s,
    () => {},
    (b) => storedIn(b, names),
  );
}

export function groupMoved(
  run: readonly Stmt[],
  fn: Fn,
): { moved: readonly Moved[]; owners: readonly Stmt[] } {
  const owners = run.filter((s) => movedTempOf(s) === undefined);
  const byTemp = new Map<string, Stmt[]>();
  for (const s of run) {
    const name = movedTempOf(s);
    if (name !== undefined) byTemp.set(name, [...(byTemp.get(name) ?? []), s]);
  }
  const moved = [...byTemp].map(([name, statements]): Moved => {
    const reads = new Set(statements.flatMap((s) => [...namesOfStmt(s)]));
    reads.delete(name);
    const writes = new Set(statements.flatMap((s) => [...stmtWriteNames(s, fn)]));
    for (const s of statements) storedIn(s, writes);
    writes.delete(name);
    return {
      name,
      unit: unitOf(statements[0]!),
      statements,
      writes,
      reads,
      referenced: false,
      shared: false,
    };
  });
  const used = new Set(owners.flatMap((s) => [...namesOfStmt(s)]));
  for (const m of moved) for (const n of m.reads) used.add(n);
  const reads = new Map<string, number>();
  for (const s of run)
    eachReadOf(s, (name) => {
      reads.set(name, (reads.get(name) ?? 0) + 1);
    });
  for (const m of moved) {
    m.referenced = used.has(m.name);
    m.shared = (reads.get(m.name) ?? 0) > 1;
  }
  return { moved, owners };
}

export function pendingIn(e: Expr, fn: Fn): string[] {
  if (fn.pending.size === 0) return [];
  const found = new Set<string>();
  namesIn(e, (n) => {
    if (fn.pending.has(n)) found.add(n);
  });
  return [...found];
}

function pendingInStmt(s: Stmt, fn: Fn): string[] {
  if (fn.pending.size === 0) return [];
  return [...namesOfStmt(s)].filter((n) => fn.pending.has(n));
}

const runsInItsArm = (name: string, fn: Fn): boolean =>
  staysInItsArm(fn.pending.get(name)!.statements[0]!);

export const runsAhead = (arm: Expr, fn: Fn): string[] =>
  pendingIn(arm, fn).filter((name) => !runsInItsArm(name, fn));

export const runsInArm = (arm: Expr, fn: Fn): boolean =>
  hasEffect(arm, fn) || pendingIn(arm, fn).some((name) => runsInItsArm(name, fn));

export const pendingInAll = (body: readonly Stmt[], fn: Fn): string[] =>
  body.flatMap((s) => pendingInStmt(s, fn));

export const acts = (s: Stmt, fn: Fn): boolean =>
  runsOutOfOrder(s, fn) ||
  holdsUnit(s) ||
  pendingInStmt(s, fn).length > 0 ||
  holdsLateStep(s, fn.writes);

function runBy(names: readonly string[], fn: Fn, seen: Set<string>, out: Set<string>): void {
  for (const name of names) {
    const m = fn.pending.get(name);
    if (m === undefined || seen.has(name)) continue;
    seen.add(name);
    for (const w of m.writes) out.add(w);
    runBy([...m.reads], fn, seen, out);
  }
}

export function writesOfPending(names: readonly string[], fn: Fn): ReadonlySet<string> {
  const out = new Set<string>();
  runBy(names, fn, new Set(), out);
  return out;
}

export function writesAfterEach(
  inOrder: readonly Expr[],
  after: ReadonlySet<string>,
  fn: Fn,
): ReadonlySet<string>[] {
  const seen = new Set<string>();
  const own = inOrder.map((e) => {
    const writes = new Set(effectsIn(e, fn));
    runBy(pendingIn(e, fn), fn, seen, writes);
    return writes;
  });
  const later: ReadonlySet<string>[] = [];
  let all = after;
  for (let i = own.length - 1; i >= 0; i--) {
    later[i] = all;
    if (own[i]!.size > 0) all = new Set([...all, ...own[i]!]);
  }
  return later;
}

export function waitingStatements(fn: Fn): ReadonlyMap<string, readonly Stmt[]> {
  const waiting = new Map<string, readonly Stmt[]>();
  const unread = new Map<string | undefined, readonly Stmt[]>();
  for (const [name, m] of fn.pending) {
    const before = unread.get(m.unit) ?? [];
    waiting.set(name, [...before, ...m.statements]);
    unread.set(m.unit, m.referenced ? [] : [...before, ...m.statements]);
  }
  return waiting;
}
