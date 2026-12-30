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

interface Arm {
  readonly isNested: boolean;
  readonly writesBefore: number;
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
  const moves = (e: Call, arm: Arm | undefined): boolean => {
    const { reads, writes } = access.of(e);
    const passes = meet(staying.reads, writes) || meet(staying.writes, [...reads, ...writes]);
    const replaces = objects.some((o) => writes.some((w) => mayHold(w, o)));
    if (arm !== undefined && (passes || writes.length > 0)) {
      refused.push({
        call: e,
        effect: effectOf(writes),
        isAfterEffect:
          passes || staying.writes.length + moved.writes.length > 0 || meet(moved.reads, writes),
        isWithinArm: arm.isNested || staying.writes.length > arm.writesBefore,
      });
      return false;
    }
    waits ||= passes || replaces;
    return true;
  };
  const armWithin = (outer: Arm | undefined): Arm =>
    outer === undefined
      ? { isNested: false, writesBefore: staying.writes.length }
      : { ...outer, isNested: true };
  const name = (e: Expr): void => {
    const object = placeOf(e);
    if (object !== undefined) objects.push(object);
  };
  const visitPlace = (place: Expr, arm: Arm | undefined): void => {
    if (place.op !== 'index' && place.op !== 'member') {
      if (!isName(place)) visit(place, arm);
      return;
    }
    visitPlace(place.base, arm);
    if (place.op !== 'index') return;
    name(place.base);
    visit(place.idx, arm);
  };
  const visit = (e: Expr, arm: Arm | undefined): void => {
    if (e.op === 'call' && loops(e) !== undefined) {
      const isMoved = moves(e, arm);
      const before = staying;
      staying = copyOf(before);
      for (const a of e.args) visit(a, arm);
      staying = before;
      if (!isMoved) return;
      const { reads, writes } = access.of(e);
      moved.reads.push(...reads);
      moved.writes.push(...writes);
      return;
    }
    if (placeOf(e) !== undefined) {
      visitPlace(e, arm);
      staying.reads.push(...readsAt(e));
      return;
    }
    if (e.op === 'call') {
      e.args.forEach((a, i) => {
        for (const part of readPartsAt(e, i)) visit(part, arm);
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
        visit(c, arm);
        return c;
      });
      return;
    }
    visit(choice.first, arm);
    const before = staying;
    const inside = armWithin(arm);
    const ends = choice.arms.map((value) => {
      staying = copyOf(before);
      visit(value, inside);
      return staying;
    });
    staying = {
      reads: [...before.reads, ...ends.flatMap((end) => end.reads.slice(before.reads.length))],
      writes: [...before.writes, ...ends.flatMap((end) => end.writes.slice(before.writes.length))],
    };
  };
  if (st.s === 'if') {
    let arm: Arm | undefined;
    for (const a of st.arms) {
      visit(a.cond, arm);
      arm = armWithin(arm);
    }
  } else if (st.s === 'assign' || st.s === 'assignOp') {
    if (st.s === 'assign') visitPlace(st.target, undefined);
    else visit(st.target, undefined);
    if (st.target.op === 'index' || st.target.op === 'member') name(st.target.base);
    visit(st.expr, undefined);
  } else
    eachStmtExpr(
      st,
      (e) => visit(e, undefined),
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
