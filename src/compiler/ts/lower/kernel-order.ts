import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachStmtExpr } from '../../../core/ir/visit.js';
import { movedTempOf } from '../sequence/moved.js';
import { mapInOrder, runsAllThree } from '../sequence/ordered-select.js';
import {
  effectOf,
  type KernelAccess,
  mayHold,
  meet,
  noAccesses,
  placeOf,
  readPartsAt,
  type Place,
} from './kernel-access.js';

type Call = Expr & { op: 'call' };

export interface RefusedLoop {
  readonly call: Call;
  readonly effect: string | undefined;
}

export interface LoopOrder {
  readonly refused: readonly RefusedLoop[];
  readonly waits: boolean;
}

export function orderOfLoops(
  st: Stmt,
  loops: (e: Expr) => FuncDecl | undefined,
  access: KernelAccess,
): LoopOrder {
  const refused: RefusedLoop[] = [];
  const objects: Place[] = [];
  let waits = false;
  let staying = noAccesses();
  const take = (e: Call, conditional: boolean): void => {
    const { reads, writes } = access.of(e);
    const passes = meet(staying.reads, writes) || meet(staying.writes, [...reads, ...writes]);
    const replaces = objects.some((o) => writes.some((w) => mayHold(w, o)));
    if (conditional && (passes || writes.length > 0))
      refused.push({ call: e, effect: effectOf(writes) });
    else if (passes || replaces) waits = true;
  };
  const name = (e: Expr): void => {
    const object = placeOf(e);
    if (object !== undefined) objects.push(object);
  };
  const visitIndices = (place: Expr, conditional: boolean): void => {
    if (place.op !== 'index' && place.op !== 'member') return;
    visitIndices(place.base, conditional);
    if (place.op !== 'index') return;
    name(place.base);
    visit(place.idx, conditional);
  };
  const visit = (e: Expr, conditional: boolean): void => {
    if (e.op === 'call' && loops(e) !== undefined) {
      take(e, conditional);
      const before = staying;
      staying = { reads: [...before.reads], writes: [...before.writes] };
      for (const a of e.args) visit(a, conditional);
      staying = before;
      return;
    }
    const place = placeOf(e);
    if (place !== undefined) {
      visitIndices(e, conditional);
      staying.reads.push(place);
      return;
    }
    if (e.op === 'call') {
      e.args.forEach((a, i) => {
        for (const part of readPartsAt(e, i)) visit(part, conditional);
        name(a);
      });
      const { reads, writes } = access.ofBody(e);
      staying.reads.push(...reads);
      staying.writes.push(...writes);
      return;
    }
    mapInOrder(e, (c) => {
      const chosen =
        (e.op === 'select' && !runsAllThree(e) && c !== e.cond) ||
        (e.op === 'logical' && c === e.b) ||
        (e.op === 'matchExpr' && c !== e.scrutinee);
      visit(c, conditional || chosen);
      return c;
    });
  };
  if (st.s === 'if') st.arms.forEach((a, i) => visit(a.cond, i > 0));
  else if (st.s === 'assign' || st.s === 'assignOp') {
    if (st.s === 'assign') visitIndices(st.target, false);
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
