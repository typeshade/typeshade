import type { FuncDecl, ModuleDecl } from '../ir/index.js';
import { writeFacts } from './effects.js';
import { bodyHasRaw } from './opt/expr-utils.js';
import { bodyCost, seedDiscardable, settledFn, whatSettlingSees } from './inline-small-cost.js';
import { isStraightLine, shapeOf, type Plan } from './inline-small-plan.js';

function once<K extends object, V>(compute: (key: K) => V): (key: K) => V {
  const known = new WeakMap<K, V>();
  return (key) => {
    if (!known.has(key)) known.set(key, compute(key));
    return known.get(key)!;
  };
}

export function inlineFacts() {
  const originals = new WeakMap<FuncDecl, FuncDecl>();
  const original = (f: FuncDecl): FuncDecl => originals.get(f) ?? f;
  const ofFunction = <V>(compute: (f: FuncDecl) => V): ((f: FuncDecl) => V) => {
    const known = once(compute);
    return (f) => known(original(f));
  };
  const writes = ofFunction(writeFacts);
  const shape = ofFunction(shapeOf);
  const sites = ofFunction((f) => {
    const out = new Map<string, number>();
    for (const c of writes(f).calls) out.set(c.fn, (out.get(c.fn) ?? 0) + 1);
    return out;
  });
  const totals = once((funcs: readonly FuncDecl[]) => {
    const out = new Map<string, number>();
    for (const f of funcs)
      for (const [name, n] of sites(f)) out.set(name, (out.get(name) ?? 0) + n);
    return out;
  });
  const settledBy = ofFunction(() => new Map<string, FuncDecl>());
  return {
    copy(f: FuncDecl): FuncDecl {
      const out = { ...f };
      originals.set(out, original(f));
      return out;
    },
    settled(f: FuncDecl, m: ModuleDecl): FuncDecl {
      const known = settledBy(f);
      const seen = whatSettlingSees(sites(f).keys(), m, seedDiscardable(f, m));
      const out = known.get(seen) ?? settledFn(f, m);
      known.set(seen, out);
      return out;
    },
    writes,
    sites,
    totals,
    raw: ofFunction((f) => bodyHasRaw(f.body)),
    plain: ofFunction(isStraightLine),
    shape: (f: FuncDecl): Plan => ({ ...shape(f), fn: f }),
    cost: ofFunction((f) => bodyCost(f.body)),
  };
}

export type InlineFacts = ReturnType<typeof inlineFacts>;
