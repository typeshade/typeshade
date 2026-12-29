import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr, mapChildren, mapStmtExpr } from '../../../core/ir/visit.js';
import type { fnReads } from '../../../core/passes/effects.js';
import { refsLocal, targetRoot } from '../../../core/passes/opt/expr-utils/roots.js';
import { readsOnce } from '../lower/optional-values/operands.js';
import type { StructLookup } from '../optional/values.js';
import type { Holds } from './reached.js';
import { movedTempOf } from './moved.js';
import { ANYTHING, readsAny, writesIn, type Fn } from './writes.js';

type Reads = ReturnType<typeof fnReads>;

export interface MoveFacts {
  readonly fn: Fn;
  readonly reads: Reads;
  readonly isCollective: Holds;
  readonly mayNotEnd: Holds;
  readonly runsHostCode: Holds;
  readonly meetsWorkgroup: Holds;
  readonly structs: StructLookup;
}

interface Uses {
  readonly least: number;
  readonly most: number;
}

const NO_USE: Uses = { least: 0, most: 0 };
const REPEATED: Uses = { least: 0, most: Infinity };

const both = (a: Uses, b: Uses): Uses => ({ least: a.least + b.least, most: a.most + b.most });

const oneOf = (arms: readonly Uses[]): Uses => ({
  least: Math.min(...arms.map((u) => u.least)),
  most: Math.max(...arms.map((u) => u.most)),
});

function usesIn(e: Expr, name: string): Uses {
  if (e.op === 'varref') return e.name === name ? { least: 1, most: 1 } : NO_USE;
  if (e.op === 'select')
    return both(usesIn(e.cond, name), oneOf([usesIn(e.ifTrue, name), usesIn(e.ifFalse, name)]));
  if (e.op === 'matchExpr')
    return both(
      usesIn(e.scrutinee, name),
      oneOf([...e.cases.map(([, arm]) => arm), e.default].map((arm) => usesIn(arm, name))),
    );
  let found = NO_USE;
  mapChildren(e, (child) => {
    found = both(found, usesIn(child, name));
    return child;
  });
  return found;
}

const usesInAll = (body: readonly Stmt[], name: string): Uses =>
  body.map((s) => usesInStmt(s, name)).reduce(both, NO_USE);

function usesInStmt(s: Stmt, name: string): Uses {
  if (s.s === 'if') {
    const tests = s.arms.map((a) => usesIn(a.cond, name)).reduce(both, NO_USE);
    const bodies = [...s.arms.map((a) => a.body), s.elseBody ?? []];
    return both(tests, oneOf(bodies.map((b) => usesInAll(b, name))));
  }
  if (s.s === 'switch') {
    const bodies = [...s.cases.map((c) => c.body), s.defaultBody ?? []];
    return both(usesIn(s.scrut, name), oneOf(bodies.map((b) => usesInAll(b, name))));
  }
  if (s.s === 'for') {
    const again = usesInAll([s.update, ...s.body], name).most + usesIn(s.cond, name).most;
    return again > 0 ? REPEATED : usesInStmt(s.init, name);
  }
  let found = NO_USE;
  eachStmtExpr(s, (e) => {
    found = both(found, usesIn(e, name));
  });
  return found;
}

export function valuesOf(s: Stmt): Expr[] {
  const found: Expr[] = [];
  const add = (e: Expr): void => void found.push(e);
  const isOwner = movedTempOf(s) === undefined;
  if (s.s === 'if' && isOwner) s.arms.forEach((a) => add(a.cond));
  else if (s.s === 'for') eachStmtExpr(s.init, add);
  else eachStmtExpr(s, add);
  return found;
}

function writtenIn(unit: readonly Stmt[], fn: Fn): ReadonlySet<string> {
  const written = new Set<string>();
  for (const [i, s] of unit.entries()) {
    for (const e of valuesOf(s)) for (const name of writesIn(e, fn)) written.add(name);
    if (i === unit.length - 1 || (s.s !== 'assign' && s.s !== 'assignOp')) continue;
    const root = targetRoot(s.target);
    if (root !== undefined) written.add(root);
  }
  return written;
}

const reads = (e: Expr, written: ReadonlySet<string>, fn: Fn, of: Reads): boolean =>
  written.has(ANYTHING) ? readsAny(e, written, fn) : refsLocal(e, written, of);

function withValue(s: Stmt, name: string, value: Expr): Stmt {
  const put = (e: Expr): Expr => {
    if (e.op === 'varref') return e.name === name ? value : e;
    let isChanged = false;
    const next = mapChildren(e, (child) => {
      const made = put(child);
      if (made !== child) isChanged = true;
      return made;
    });
    return isChanged ? next : e;
  };
  const inside = (b: Stmt): Stmt => mapStmtExpr(b, put, inside);
  return inside(s);
}

function occurrencesIn(body: readonly Stmt[], name: string): number {
  let count = 0;
  const visit = (e: Expr): void =>
    eachExpr(e, (x) => {
      if (x.op === 'varref' && x.name === name) count++;
    });
  for (const s of body) eachStmtExpr(s, visit);
  return count;
}

function holdsChoice(e: Expr): boolean {
  let found = false;
  eachExpr(e, (x) => {
    if (x.op === 'matchExpr') found = true;
  });
  return found;
}

export function putBack(
  name: string,
  value: Expr,
  unit: readonly Stmt[],
  later: readonly Stmt[],
  { fn, reads: of }: MoveFacts,
): Stmt[] | undefined {
  const { least, most } = usesInAll(later, name);
  const isOnce = least === 1 && most === 1;
  if (!isOnce && !(most > 0 && readsOnce(value))) return undefined;
  if (holdsChoice(value) && occurrencesIn(later, name) > 1) return undefined;
  if (reads(value, writtenIn(unit, fn), fn, of)) return undefined;
  return later.map((s) => withValue(s, name, value));
}
