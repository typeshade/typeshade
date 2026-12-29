import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../ir/nodes.js';
import { hostNames } from '../../ir/host-functions.js';
import { eachStmtExpr, eachExpr } from '../../ir/visit.js';
import { readsInPlace } from '../reads-in-place.js';
import { effectsOf } from './call-effects.js';
import { targetRoot } from '../opt/expr-utils/roots.js';
import type { HostCallers } from '../host-calls.js';
import type { Effects, NonUniformSource, ReturnDeps } from './types.js';
import { isBuiltinCall } from '../../builtin-ids.js';

export type Call = Extract<Expr, { op: 'call' }>;

export function callsOf(f: FuncDecl, byName: ReadonlyMap<string, FuncDecl>): Call[] {
  const out: Call[] = [];
  const visit = (s: Stmt): void =>
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          if (x.op === 'call' && byName.has(x.fn) && !isBuiltinCall(x)) out.push(x);
        }),
      visit,
    );
  f.body.forEach(visit);
  return out;
}

function varsOf(f: FuncDecl): Set<string> {
  const out = new Set<string>();
  const visit = (s: Stmt): void => {
    if (s.s === 'var') out.add(s.name);
    eachStmtExpr(s, () => undefined, visit);
  };
  f.body.forEach(visit);
  return out;
}

function reachesItself(name: string, calls: ReadonlyMap<string, readonly Call[]>): boolean {
  const seen = new Set<string>();
  const next = [name];
  for (let at = next.pop(); at !== undefined; at = next.pop())
    for (const { fn } of calls.get(at) ?? []) {
      if (fn === name) return true;
      if (seen.has(fn)) continue;
      seen.add(fn);
      next.push(fn);
    }
  return false;
}

export function returnDependencies(
  m: ModuleDecl,
  byName: ReadonlyMap<string, FuncDecl>,
  sourceOf: (name: string) => NonUniformSource | undefined,
  callers: HostCallers,
): ReturnDeps {
  const calls = new Map(m.funcs.map((f) => [f.name, callsOf(f, byName)]));
  const globals = new Set([...m.bindings, ...(m.vars ?? [])].map((x) => x.name));
  const recursive = new Set(m.funcs.filter((f) => reachesItself(f.name, calls)).map((f) => f.name));

  // Why: a parameter that a function only reads is a pointer where the call hands it a place, and a
  // value otherwise (Rule 8.28), so a function has one summary for each set of such parameters.
  const placedBy = (call: Call, places: ReadonlySet<string>): Set<number> => {
    const f = byName.get(call.fn)!;
    return new Set(
      f.params.flatMap((p, i) => {
        const root = readsInPlace(f, p) && call.args[i] ? targetRoot(call.args[i]) : undefined;
        return root !== undefined && (places.has(root) || globals.has(root)) ? [i] : [];
      }),
    );
  };

  const hostFns = hostNames(m);
  const summaries = new Map<string, Effects>();
  const summaryOf = (call: Call, places: ReadonlySet<string>): Effects | undefined => {
    const f = isBuiltinCall(call) ? undefined : byName.get(call.fn);
    if (f === undefined) return undefined;
    const placed = placedBy(call, places);
    const key = `${f.name}|${[...placed].join()}`;
    const known = summaries.get(key);
    if (known !== undefined) return known;
    const effects: Effects = recursive.has(f.name)
      ? {
          result: { params: new Set(f.params.keys()), nonUniform: 'recursion' },
          objects: new Map(),
          inPlace: placed,
        }
      : effectsOf(f, placed, summaryOf, sourceOf, hostFns, callers);
    summaries.set(key, effects);
    return effects;
  };

  const placesOf = new Map(
    m.funcs.map((f) => {
      const written = f.params.filter((p) => p.mode === 'inout').map((p) => p.name);
      return [f.name, new Set([...varsOf(f), ...written])];
    }),
  );
  const pending = [...m.funcs];
  for (let f = pending.pop(); f !== undefined; f = pending.pop())
    for (const call of calls.get(f.name)!) {
      const callee = byName.get(call.fn)!;
      const places = placesOf.get(callee.name)!;
      const before = places.size;
      for (const i of placedBy(call, placesOf.get(f.name)!)) places.add(callee.params[i]!.name);
      if (places.size > before) pending.push(callee);
    }

  return (call, caller) => summaryOf(call, placesOf.get(caller.name) ?? new Set());
}
