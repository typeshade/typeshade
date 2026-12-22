import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { typeKey } from '../../../core/ir/types.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { isBuiltHere, type Lowered } from './sole-name.js';
import { paramsOf, placeOf, type Place } from './written-while-held.js';

export interface CallWrites {
  readonly shared: Set<string>;
  readonly through: ReadonlyMap<string, Set<string>>;
}

export type WritesOfCalls = (callee: string) => CallWrites | undefined;

export function writtenPlaces(
  call: Expr & { readonly op: 'call' },
  lowered: Lowered,
  writesOf: WritesOfCalls,
): readonly Place[] {
  const writes = writesOf(call.fn);
  const places: Place[] = [{ root: undefined, owners: [...(writes?.shared ?? [])] }];
  paramsOf(call, lowered.funcs).forEach((p, i) => {
    const arg = call.args[i];
    if (p.mode !== 'inout' || arg === undefined) return;
    const { root, owners } = placeOf(arg);
    const inner = writes === undefined ? [typeKey(p.type)] : [...writes.through.get(p.name)!];
    if (inner.length > 0) places.push({ root, owners: [...inner, ...owners] });
  });
  return places;
}

export function writesOfCalls(lowered: Lowered): WritesOfCalls {
  const summaries = new Map<string, CallWrites>();
  for (const f of lowered.funcs.values())
    summaries.set(f.name, {
      shared: new Set(),
      through: new Map(f.params.map((p) => [p.name, new Set<string>()])),
    });
  const writesOf: WritesOfCalls = (callee) => summaries.get(callee);
  const built = new Map<string, boolean>();
  const isNewHere = (f: FuncDecl, root: string): boolean => {
    const key = `${f.name} ${root}`;
    const known = built.get(key) ?? isBuiltHere(f, root, lowered);
    built.set(key, known);
    return known;
  };
  for (let grew = true; grew;) {
    grew = false;
    for (const f of lowered.funcs.values()) {
      const mine = summaries.get(f.name)!;
      const take = ({ root, owners }: Place): void => {
        const param = f.params.find((p) => p.name === root && p.mode === 'inout');
        const into = param === undefined ? mine.shared : mine.through.get(param.name)!;
        const written = param === undefined ? owners : [typeKey(param.type), ...owners];
        const news = written.filter((t) => !into.has(t));
        if (news.length === 0) return;
        if (param === undefined && root !== undefined && isNewHere(f, root)) return;
        for (const t of news) into.add(t);
        grew = true;
      };
      const visit = (e: Expr): void => {
        if (e.op === 'call') writtenPlaces(e, lowered, writesOf).forEach(take);
      };
      const walk = (s: Stmt): void => {
        if (s.s === 'assign' || s.s === 'assignOp') take(placeOf(s.target));
        eachStmtExpr(s, (e) => eachExpr(e, visit), walk);
      };
      f.body.forEach(walk);
    }
  }
  return writesOf;
}
