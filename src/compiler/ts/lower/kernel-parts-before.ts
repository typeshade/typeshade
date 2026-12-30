import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { movedTempOf } from '../sequence/moved.js';
import { mapInOrder } from '../sequence/ordered-select.js';
import type { Accesses, KernelAccess, Place } from './kernel-access.js';
import { choiceOf } from './kernel-choice.js';

export interface PartsBefore extends Accesses {
  readonly writesInAnArm: boolean;
}

const asStatement = (expr: Expr): Stmt => ({ s: 'return', expr });

const readsOneOf = (e: Expr, names: ReadonlySet<string>): boolean => {
  let found = false;
  eachExpr(e, (x) => (found ||= x.op === 'varref' && names.has(x.name)));
  return found;
};

function partsAheadOf(names: ReadonlySet<string>, e: Expr): Stmt[] {
  if (!readsOneOf(e, names)) return [asStatement(e)];
  if (e.op === 'varref') return [];
  const choice = choiceOf(e);
  if (choice !== undefined) {
    const first = partsAheadOf(names, choice.first);
    const arms = choice.arms.filter((arm) => readsOneOf(arm, names));
    return [...first, ...arms.flatMap((arm) => partsAheadOf(names, arm))];
  }
  const parts: Stmt[] = [];
  let isReached = false;
  mapInOrder(e, (c) => {
    if (!isReached) parts.push(...partsAheadOf(names, c));
    isReached ||= readsOneOf(c, names);
    return c;
  });
  return parts;
}

function partsAheadIn(names: ReadonlySet<string>, s: Stmt): Stmt[] | undefined {
  const parts: Stmt[] = [];
  let isReached = false;
  eachStmtExpr(
    s,
    (e) => {
      if (!isReached) parts.push(...partsAheadOf(names, e));
      isReached ||= readsOneOf(e, names);
    },
    () => {},
  );
  return isReached ? parts : undefined;
}

function writesInAnArm(s: Stmt, access: KernelAccess): boolean {
  const writes = (part: Stmt): boolean => access.ofStatement(part).writes.length > 0;
  if (s.s === 'if') return writes(s);
  let found = false;
  eachStmtExpr(
    s,
    (e) =>
      eachExpr(e, (x) => {
        found ||= choiceOf(x)?.arms.some((arm) => writes(asStatement(arm))) === true;
      }),
    () => {},
  );
  return found;
}

export function partsBefore(unit: readonly Stmt[], at: number, access: KernelAccess): PartsBefore {
  const before = unit.slice(0, at);
  const own = movedTempOf(unit[at]!);
  const waiting = new Set(own === undefined ? [] : [own]);
  for (const s of unit.slice(at + 1)) {
    const parts = partsAheadIn(waiting, s);
    if (parts === undefined) continue;
    before.push(...parts);
    const temp = movedTempOf(s);
    if (temp !== undefined) waiting.add(temp);
  }
  const temps = new Set(unit.map(movedTempOf));
  const apart = (places: readonly Place[]): Place[] =>
    places.filter(({ root }) => !temps.has(root));
  const all = before.map((s) => {
    const { reads, writes } = access.ofStatement(s);
    return { s, reads: apart(reads), writes: apart(writes) };
  });
  return {
    reads: all.flatMap(({ reads }) => reads),
    writes: all.flatMap(({ writes }) => writes),
    writesInAnArm: all.some(({ s, writes }) => writes.length > 0 && writesInAnArm(s, access)),
  };
}
