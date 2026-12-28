import type { Expr, Stmt } from '../../../ir/index.js';
import { eachStmtExpr, mapChildren } from '../../../ir/visit.js';
import { exprHasEffect, type FnWrites } from '../../effects.js';
import { keyOf } from '../expr-utils.js';

export interface Site {
  readonly bp: readonly string[];
  readonly idx: number;
}

export interface Placed<T> extends Site {
  readonly group: readonly T[];
}

export interface LateKey {
  readonly key: string;
  readonly writes: FnWrites;
  readonly blockAt: (bp: readonly string[]) => readonly Stmt[];
}

export const statementAt = (o: Site, bp: readonly string[]): number =>
  o.bp.length === bp.length ? o.idx : Number(o.bp[bp.length]!.split('#')[0]);

function evaluates(e: Expr, key: string): boolean {
  if (keyOf(e) === key) return true;
  if (e.op === 'logical') return evaluates(e.a, key);
  if (e.op === 'select') return evaluates(e.cond, key);
  if (e.op === 'matchExpr') return evaluates(e.scrutinee, key);
  let found = false;
  mapChildren(e, (child) => {
    found ||= evaluates(child, key);
    return child;
  });
  return found;
}

const runs = (e: Expr, { key, writes }: LateKey): boolean =>
  !exprHasEffect(e, writes) && evaluates(e, key);

function runsInStatement(s: Stmt, late: LateKey): boolean {
  const every = (bodies: readonly (readonly Stmt[])[]): boolean =>
    bodies.every((body) => runsInList(body, late));
  if (s.s === 'if') {
    if (runs(s.arms[0]!.cond, late)) return true;
    const quiet = s.arms.every((a) => !exprHasEffect(a.cond, late.writes));
    return quiet && s.elseBody !== undefined && every([...s.arms.map((a) => a.body), s.elseBody]);
  }
  if (s.s === 'switch') {
    if (runs(s.scrut, late)) return true;
    const quiet = !exprHasEffect(s.scrut, late.writes);
    return (
      quiet && s.defaultBody !== undefined && every([...s.cases.map((c) => c.body), s.defaultBody])
    );
  }
  if (s.s === 'for')
    return runsInStatement(s.init, late) || (!mayLeave(s.init, late) && runs(s.cond, late));
  const own: Expr[] = [];
  eachStmtExpr(
    s,
    (e) => own.push(e),
    () => {},
  );
  return (
    own.every((e) => !exprHasEffect(e, late.writes)) && own.some((e) => evaluates(e, late.key))
  );
}

const LEAVES: ReadonlySet<Stmt['s']> = new Set([
  'return',
  'discard',
  'break',
  'continue',
  'raw',
  'placeholder',
]);

function mayLeave(s: Stmt, late: LateKey): boolean {
  let found = LEAVES.has(s.s);
  eachStmtExpr(
    s,
    (e) => {
      found ||= exprHasEffect(e, late.writes);
    },
    (inner) => {
      found ||= mayLeave(inner, late);
    },
  );
  return found;
}

function runsInList(body: readonly Stmt[], late: LateKey): boolean {
  for (const s of body) {
    if (runsInStatement(s, late)) return true;
    if (mayLeave(s, late)) return false;
  }
  return false;
}

export function lateGroups<T extends Site>(
  list: readonly T[],
  late: LateKey,
  bp: readonly string[] = [],
): Placed<T>[] {
  const block = late.blockAt(bp);
  const start = [...new Set(list.map((o) => statementAt(o, bp)))]
    .sort((a, b) => a - b)
    .find((i) => runsInList(block.slice(i), late));
  const out: Placed<T>[] = [];
  const arms = new Map<string, T[]>();
  const covered: T[] = [];
  for (const o of list) {
    if (start !== undefined && statementAt(o, bp) >= start) covered.push(o);
    else if (o.bp.length > bp.length) {
      const step = o.bp[bp.length]!;
      const at = arms.get(step);
      if (at) at.push(o);
      else arms.set(step, [o]);
    }
  }
  if (start !== undefined && covered.length >= 2) out.push({ group: covered, bp, idx: start });
  for (const [step, arm] of arms)
    if (arm.length >= 2) out.push(...lateGroups(arm, late, [...bp, step]));
  return out;
}
