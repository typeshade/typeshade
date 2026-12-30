import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import { eachExpr } from '../../../../core/ir/visit.js';
import type { LoweringScope } from '../../context.js';
import { isCopy } from '../../copied-value.js';
import { sameBranchAs } from '../../sequence/written-branch.js';

export type StoreEach = (list: Expr) => readonly Stmt[];

const COPY = /^_list(_\d+)?$/;

export const isListCopy = (s: Extract<Stmt, { s: 'let' }>): boolean =>
  COPY.test(s.name) && rootsOf(s.expr).length > 0;

export function rootName(e: Expr): string | undefined {
  if (e.op === 'member' || e.op === 'index') return rootName(e.base);
  return e.op === 'varref' || e.op === 'param' ? e.name : undefined;
}

function mayBeOnePlace(a: Expr, b: Expr): boolean {
  if (a.op === 'member' && b.op === 'member')
    return a.field === b.field && mayBeOnePlace(a.base, b.base);
  if (a.op === 'index' && b.op === 'index') {
    const apart = a.idx.op === 'lit' && b.idx.op === 'lit' && a.idx.value !== b.idx.value;
    return !apart && mayBeOnePlace(a.base, b.base);
  }
  const root = rootName(a);
  return a.op !== 'member' && a.op !== 'index' && root !== undefined && root === rootName(b)
    ? b.op !== 'member' && b.op !== 'index'
    : false;
}

export function storesInto(place: Expr, list: Expr): boolean {
  if (isCopy(list)) return false;
  if (list.op === 'select')
    return storesInto(place, list.ifTrue) || storesInto(place, list.ifFalse);
  return place.op === 'index' && mayBeOnePlace(place.base, list);
}

export function rootsOf(list: Expr): readonly string[] {
  if (isCopy(list)) return [];
  if (list.op === 'select') return [...rootsOf(list.ifTrue), ...rootsOf(list.ifFalse)];
  const root = rootName(list);
  return root === undefined ? [] : [root];
}

function calls(e: Expr): boolean {
  let found = false;
  eachExpr(e, (x) => {
    if (x.op === 'call' && x.declRef !== undefined) found = true;
  });
  return found;
}

function readsWhatItStores(places: readonly Expr[], list: Expr): boolean {
  if (places.some(calls)) return false;
  return places.some((p) => storesInto(p, list));
}

function hold(value: Expr, scope: LoweringScope, out: Stmt[]): Expr {
  if (value.op === 'lit') return value;
  const name = scope.defineTemp('_list', value.type);
  out.push({ s: 'let', name, expr: value });
  return { op: 'varref', type: value.type, name };
}

function heldPath(place: Expr, scope: LoweringScope, out: Stmt[]): Expr {
  if (place.op === 'member') return { ...place, base: heldPath(place.base, scope, out) };
  if (place.op !== 'index') return place;
  const base = heldPath(place.base, scope, out);
  return { ...place, base, idx: hold(place.idx, scope, out) };
}

export function storeFromList(
  places: readonly Expr[],
  value: Expr,
  scope: LoweringScope,
  store: StoreEach,
): Stmt[] {
  const live = readsWhatItStores(places, value);
  if (live && value.op === 'select') {
    const branch = (arm: Expr): Stmt[] => storeFromList(places, arm, scope, store);
    const arms = [{ cond: value.cond, body: branch(value.ifTrue) }];
    return [sameBranchAs<Stmt>(value, { s: 'if', arms, elseBody: branch(value.ifFalse) })];
  }
  const setup: Stmt[] = [];
  const list = live ? heldPath(value, scope, setup) : hold(value, scope, setup);
  return [...setup, ...store(list)];
}
