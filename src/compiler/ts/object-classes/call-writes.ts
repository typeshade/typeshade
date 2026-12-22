import type ts from 'typescript';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { typeKey } from '../../../core/ir/types.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { celledIn } from '../function-values/cells/registry.js';
import type { Lowered } from './known-uses.js';
import { isBuiltHere } from './sole-name.js';
import { paramsOf, placeOf, type Place } from './written-while-held.js';

export interface CallWrites {
  readonly shared: Map<ts.Node | undefined, Set<string>>;
  readonly through: ReadonlyMap<string, Map<string, Written>>;
}

type Written = Omit<Place, 'root'>;

const DEPTH = 3;

function cut({ owners, steps, isExact }: Written): Written {
  return { owners, steps: steps.slice(0, DEPTH), isExact: isExact && steps.length <= DEPTH };
}

const keyOf = ({ owners, steps, isExact }: Written): string =>
  `${owners.join()}|${steps.map((s) => s ?? '*').join()}|${String(isExact)}`;

export type WritesOfCalls = (callee: string) => CallWrites | undefined;

export function writtenPlaces(
  call: Expr & { readonly op: 'call' },
  lowered: Lowered,
  writesOf: WritesOfCalls,
): readonly Place[] {
  const writes = writesOf(call.fn);
  const nowhere = { root: undefined, steps: [], isExact: false };
  const places: Place[] = [...(writes?.shared ?? [])].map(([site, owners]) => ({
    ...nowhere,
    owners: [...owners],
    site,
  }));
  paramsOf(call, lowered.funcs).forEach((p, i) => {
    const arg = call.args[i];
    if (p.mode !== 'inout' || arg === undefined) return;
    const at = placeOf(arg);
    const unknown: Written = { owners: [typeKey(p.type)], steps: [], isExact: false };
    const inner = writes === undefined ? [unknown] : [...writes.through.get(p.name)!.values()];
    for (const w of inner)
      places.push({
        root: at.root,
        owners: [...new Set([...w.owners, ...at.owners])].sort(),
        steps: [...at.steps, ...w.steps],
        isExact: w.isExact,
      });
  });
  return places;
}

export function writesOfCalls(lowered: Lowered): WritesOfCalls {
  const summaries = new Map<string, CallWrites>();
  for (const f of lowered.funcs.values())
    summaries.set(f.name, {
      shared: new Map(),
      through: new Map(f.params.map((p) => [p.name, new Map<string, Written>()])),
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
      const take = (place: Place): void => {
        const param = f.params.find((p) => p.name === place.root && p.mode === 'inout');
        if (param !== undefined) {
          const written = cut(place);
          const into = mine.through.get(param.name)!;
          const key = keyOf(written);
          if (into.has(key)) return;
          into.set(key, written);
          grew = true;
          return;
        }
        const site = place.site ?? celledIn(f.name).get(place.root ?? '')?.site;
        const known = mine.shared.get(site) ?? new Set<string>();
        const news = place.owners.filter((t) => !known.has(t));
        if (news.length === 0) return;
        if (place.root !== undefined && isNewHere(f, place.root)) return;
        mine.shared.set(site, new Set([...known, ...news]));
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
