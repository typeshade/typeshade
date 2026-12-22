import type { FuncDecl, ModuleDecl } from '../../ir/nodes.js';
import { eachStmtExpr, eachExpr } from '../../ir/visit.js';
import { effectsOf } from './call-effects.js';
import type { Effects, NonUniformSource, ReturnDeps, Taint } from './types.js';

function calleesOf(f: FuncDecl, byName: ReadonlyMap<string, FuncDecl>): Set<string> {
  const out = new Set<string>();
  const visit = (s: FuncDecl['body'][number]): void =>
    eachStmtExpr(
      s,
      (e) => eachExpr(e, (x) => void (x.op === 'call' && byName.has(x.fn) && out.add(x.fn))),
      visit,
    );
  f.body.forEach(visit);
  return out;
}

function reachesItself(name: string, callees: ReadonlyMap<string, ReadonlySet<string>>): boolean {
  const seen = new Set<string>();
  const next = [...(callees.get(name) ?? [])];
  for (let at = next.pop(); at !== undefined; at = next.pop()) {
    if (at === name) return true;
    if (seen.has(at)) continue;
    seen.add(at);
    next.push(...(callees.get(at) ?? []));
  }
  return false;
}

export function returnDependencies(
  m: ModuleDecl,
  byName: ReadonlyMap<string, FuncDecl>,
  sourceOf: (name: string) => NonUniformSource | undefined,
): ReturnDeps {
  const callees = new Map(m.funcs.map((f) => [f.name, calleesOf(f, byName)]));
  const out = new Map<string, Effects>();
  const recursive = new Map<string, Taint>();
  for (const f of m.funcs)
    if (reachesItself(f.name, callees)) {
      const result: Taint = { params: new Set(f.params.keys()), nonUniform: 'recursion' };
      recursive.set(f.name, result);
      out.set(f.name, { result, objects: new Map(), inPlace: new Set() });
    }
  const seen = new Set<string>();
  const summarise = (f: FuncDecl): void => {
    if (seen.has(f.name)) return;
    seen.add(f.name);
    for (const name of callees.get(f.name) ?? []) summarise(byName.get(name)!);
    const effects = effectsOf(f, out, sourceOf);
    out.set(f.name, { ...effects, result: recursive.get(f.name) ?? effects.result });
  };
  m.funcs.forEach(summarise);
  return out;
}
