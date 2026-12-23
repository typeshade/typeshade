import type { FuncDecl } from '../ir/index.js';
import { writeFacts } from './effects.js';
import { bodyHasRaw } from './opt/expr-utils.js';
import { bodyCost } from './inline-small-cost.js';
import { isStraightLine, shapeOf } from './inline-small-plan.js';

function once<K extends object, V>(compute: (key: K) => V): (key: K) => V {
  const known = new WeakMap<K, V>();
  return (key) => {
    if (!known.has(key)) known.set(key, compute(key));
    return known.get(key)!;
  };
}

export function inlineFacts() {
  const writes = once(writeFacts);
  const sites = once((f: FuncDecl) => {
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
  return {
    writes,
    sites,
    totals,
    raw: once((f: FuncDecl) => bodyHasRaw(f.body)),
    plain: once(isStraightLine),
    shape: once(shapeOf),
    cost: once((f: FuncDecl) => bodyCost(f.body)),
  };
}

export type InlineFacts = ReturnType<typeof inlineFacts>;
