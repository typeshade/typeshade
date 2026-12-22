import type { FuncDecl, ModuleDecl } from '../../ir/nodes.js';
import { eachStmtExpr, eachExpr } from '../../ir/visit.js';
import { effectsOf } from './call-effects.js';
import type { Effects, NonUniformSource, ReturnDeps } from './types.js';

function calleesOf(f: FuncDecl): Set<string> {
  const out = new Set<string>();
  const visit = (s: FuncDecl['body'][number]): void =>
    eachStmtExpr(s, (e) => eachExpr(e, (x) => void (x.op === 'call' && out.add(x.fn))), visit);
  f.body.forEach(visit);
  return out;
}

export function returnDependencies(
  m: ModuleDecl,
  byName: ReadonlyMap<string, FuncDecl>,
  sourceOf: (name: string) => NonUniformSource | undefined,
): ReturnDeps {
  const out = new Map<string, Effects>();
  const seen = new Set<string>();
  const summarise = (f: FuncDecl): void => {
    if (seen.has(f.name)) return;
    seen.add(f.name);
    for (const name of calleesOf(f)) {
      const callee = byName.get(name);
      if (callee !== undefined) summarise(callee);
    }
    out.set(f.name, effectsOf(f, out, sourceOf));
  };
  m.funcs.forEach(summarise);
  return out;
}
