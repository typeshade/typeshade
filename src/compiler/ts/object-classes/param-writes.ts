import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import type { Lowered } from './known-uses.js';
import { paramsOf, placeOf, type Place, type Step } from './lowered-places.js';

export type Written = Pick<Place, 'root' | 'steps'>;

type Inside = readonly Step[];

export type WritesOfCalls = (callee: string, param: string) => readonly Inside[] | undefined;

const WHOLE: Inside = [];

export function writtenPlaces(
  call: Expr & { readonly op: 'call' },
  lowered: Lowered,
  writesOf: WritesOfCalls,
): readonly Written[] {
  return paramsOf(call, lowered.funcs).flatMap((p, i) => {
    const arg = call.args[i];
    if (p.mode !== 'inout' || arg === undefined) return [];
    const { root, steps } = placeOf(arg);
    return (writesOf(call.fn, p.name) ?? [WHOLE]).map((w) => ({ root, steps: [...steps, ...w] }));
  });
}

export function writesOfCalls(lowered: Lowered): WritesOfCalls {
  const known = new Map<string, Map<string, Inside[]>>();
  for (const f of lowered.funcs.values())
    known.set(f.name, new Map(f.params.map((p) => [p.name, [] as Inside[]])));
  const writesOf: WritesOfCalls = (callee, param) => known.get(callee)?.get(param);
  let grew = true;
  const take = (f: FuncDecl, place: Written): void => {
    const param = f.params.find((p) => p.name === place.root && p.mode === 'inout');
    if (param === undefined) return;
    const written = place.steps.slice(0, 1);
    const into = known.get(f.name)!.get(param.name)!;
    if (into.some((w) => w.length === written.length && w[0] === written[0])) return;
    into.push(written);
    grew = true;
  };
  const read = (f: FuncDecl): void => {
    const visit = (e: Expr): void => {
      if (e.op === 'call') writtenPlaces(e, lowered, writesOf).forEach((p) => take(f, p));
    };
    const walk = (s: Stmt): void => {
      if (s.s === 'assign' || s.s === 'assignOp') take(f, placeOf(s.target));
      eachStmtExpr(s, (e) => eachExpr(e, visit), walk);
    };
    f.body.forEach(walk);
  };
  while (grew) {
    grew = false;
    lowered.funcs.forEach(read);
  }
  return writesOf;
}
