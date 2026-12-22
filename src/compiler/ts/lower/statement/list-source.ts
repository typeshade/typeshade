import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import { eachExpr } from '../../../../core/ir/visit.js';
import type { LoweringScope } from '../../context.js';

export type StoreEach = (list: Expr) => readonly Stmt[];

function rootOf(e: Expr): string | undefined {
  if (e.op === 'member' || e.op === 'index') return rootOf(e.base);
  return e.op === 'varref' || e.op === 'param' ? e.name : undefined;
}

function rootsOf(list: Expr): readonly string[] {
  if (list.op === 'select') return [...rootsOf(list.ifTrue), ...rootsOf(list.ifFalse)];
  const root = rootOf(list);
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
  const roots = rootsOf(list);
  return places.some((p) => roots.includes(rootOf(p) ?? ''));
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
    return [{ s: 'if', arms, elseBody: branch(value.ifFalse) }];
  }
  const setup: Stmt[] = [];
  const list = live ? heldPath(value, scope, setup) : hold(value, scope, setup);
  return [...setup, ...store(list)];
}
