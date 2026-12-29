import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachStmtExpr } from '../../../core/ir/visit.js';
import { movedTempOf } from '../sequence/moved.js';
import { mapInOrder, runsAllThree } from '../sequence/ordered-select.js';
import {
  type Accesses,
  effectOf,
  isName,
  type KernelAccess,
  mayHold,
  meet,
  noAccesses,
  placeOf,
  readPartsAt,
  readsAt,
  readToPass,
  type Place,
} from './kernel-access.js';
import type { MethodInPart } from './kernel-gap.js';

type Call = Expr & { op: 'call' };

export interface LoopOrder {
  readonly refused: readonly MethodInPart[];
  readonly waits: boolean;
}

const copyOf = ({ reads, writes }: Accesses): Accesses => ({
  reads: [...reads],
  writes: [...writes],
});

function choiceOf(e: Expr): { readonly first: Expr; readonly arms: readonly Expr[] } | undefined {
  if (e.op === 'select' && !runsAllThree(e)) return { first: e.cond, arms: [e.ifTrue, e.ifFalse] };
  if (e.op === 'logical') return { first: e.a, arms: [e.b] };
  if (e.op === 'matchExpr')
    return { first: e.scrutinee, arms: [...e.cases.map(([, value]) => value), e.default] };
  return undefined;
}

export function orderOfLoops(
  st: Stmt,
  loops: (e: Expr) => FuncDecl | undefined,
  access: KernelAccess,
): LoopOrder {
  const refused: MethodInPart[] = [];
  const objects: Place[] = [];
  let waits = false;
  let staying = noAccesses();
  const moved = noAccesses();
  const moves = (e: Call, conditional: boolean): boolean => {
    const { reads, writes } = access.of(e);
    const passes = meet(staying.reads, writes) || meet(staying.writes, [...reads, ...writes]);
    const replaces = objects.some((o) => writes.some((w) => mayHold(w, o)));
    if (conditional && (passes || writes.length > 0)) {
      refused.push({
        call: e,
        effect: effectOf(writes),
        isAfterEffect:
          passes || staying.writes.length + moved.writes.length > 0 || meet(moved.reads, writes),
      });
      return false;
    }
    waits ||= passes || replaces;
    return true;
  };
  const name = (e: Expr): void => {
    const object = placeOf(e);
    if (object !== undefined) objects.push(object);
  };
  const visitPlace = (place: Expr, conditional: boolean): void => {
    if (place.op !== 'index' && place.op !== 'member') {
      if (!isName(place)) visit(place, conditional);
      return;
    }
    visitPlace(place.base, conditional);
    if (place.op !== 'index') return;
    name(place.base);
    visit(place.idx, conditional);
  };
  const visit = (e: Expr, conditional: boolean): void => {
    if (e.op === 'call' && loops(e) !== undefined) {
      const isMoved = moves(e, conditional);
      const before = staying;
      staying = copyOf(before);
      for (const a of e.args) visit(a, conditional);
      staying = before;
      if (!isMoved) return;
      const { reads, writes } = access.of(e);
      moved.reads.push(...reads);
      moved.writes.push(...writes);
      return;
    }
    if (placeOf(e) !== undefined) {
      visitPlace(e, conditional);
      staying.reads.push(...readsAt(e));
      return;
    }
    if (e.op === 'call') {
      e.args.forEach((a, i) => {
        for (const part of readPartsAt(e, i)) visit(part, conditional);
        name(a);
        staying.reads.push(...readToPass(e, i));
      });
      const { reads, writes } = access.ofBody(e);
      staying.reads.push(...reads);
      staying.writes.push(...writes);
      return;
    }
    const choice = choiceOf(e);
    if (choice === undefined) {
      mapInOrder(e, (c) => {
        visit(c, conditional);
        return c;
      });
      return;
    }
    visit(choice.first, conditional);
    const before = staying;
    const ends = choice.arms.map((arm) => {
      staying = copyOf(before);
      visit(arm, true);
      return staying;
    });
    staying = {
      reads: [...before.reads, ...ends.flatMap((end) => end.reads.slice(before.reads.length))],
      writes: [...before.writes, ...ends.flatMap((end) => end.writes.slice(before.writes.length))],
    };
  };
  if (st.s === 'if') st.arms.forEach((a, i) => visit(a.cond, i > 0));
  else if (st.s === 'assign' || st.s === 'assignOp') {
    if (st.s === 'assign') visitPlace(st.target, false);
    else visit(st.target, false);
    if (st.target.op === 'index' || st.target.op === 'member') name(st.target.base);
    visit(st.expr, false);
  } else
    eachStmtExpr(
      st,
      (e) => visit(e, false),
      () => {},
    );
  return { refused, waits };
}

export function clash(unit: readonly Stmt[], access: KernelAccess): boolean {
  const temps = new Set(unit.map(movedTempOf));
  const apart = (places: readonly Place[]): Place[] =>
    places.filter(({ root }) => !temps.has(root));
  const all = unit.map((s) => {
    const { reads, writes } = access.ofStatement(s);
    return { reads: apart(reads), writes: apart(writes) };
  });
  return all.some(({ writes }, i) =>
    all.some((other, k) => k !== i && meet([...other.reads, ...other.writes], writes)),
  );
}
