import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../ir/index.js';
import { typeKey } from '../ir/types.js';
import { eachBodyExpr } from './opt/sroa/blocks.js';
import { targetRoot } from './opt/expr-utils/roots.js';
import { fnWrites, SYNC_WRITE } from './effects.js';
import { isLeaf } from './inline-small-plan.js';

export function onlyReadsReferences(m: ModuleDecl, f: FuncDecl): boolean {
  if (!f.params.some((p) => p.mode === 'inout')) return true;
  const written = fnWrites(m).get(f.name) ?? new Set<string>();
  if (written.has(SYNC_WRITE)) return false;
  if (f.params.some((p) => p.mode === 'inout' && written.has(p.name))) return false;
  let steady = true;
  for (const caller of m.funcs)
    eachBodyExpr(caller.body, (e) => {
      if (e.op !== 'call' || e.fn !== f.name) return;
      f.params.forEach((p, i) => {
        if (p.mode !== 'inout') return;
        const arg = e.args[i]!;
        const root = targetRoot(arg);
        if (root === undefined || written.has(root) || typeKey(arg.type) !== typeKey(p.type))
          steady = false;
      });
    });
  return steady;
}

export function placeWithSteadyIndices(place: Expr, prefix: string, lifted: Stmt[]): Expr {
  if (place.op === 'member')
    return { ...place, base: placeWithSteadyIndices(place.base, prefix, lifted) };
  if (place.op !== 'index') return place;
  const base = placeWithSteadyIndices(place.base, prefix, lifted);
  if (isLeaf(place.idx)) return { ...place, base };
  const name = `${prefix}x${lifted.length}`;
  lifted.push({ s: 'let', name, expr: place.idx });
  return { ...place, base, idx: { op: 'varref', type: place.idx.type, name } };
}
