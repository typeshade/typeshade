import type { ModuleDecl } from '../ir/index.js';
import { inheritSpellings } from '../spelling-plan.js';
import { atomicFallback } from '../passes/atomic-fallback.js';
import { usesAtomicVec2u } from '../passes/required-caps.js';
import type { Pack, PackEntry } from '../manifest-types.js';
import type { PackAtomicFallback } from './atomic-fallback-types.js';

function withResolveBindings(
  entries: readonly PackEntry[],
  resolves: ReadonlyMap<string, PackEntry>,
): PackEntry[] {
  return entries.map((e) => {
    const resolve = resolves.get(e.name);
    if (resolve === undefined) return e;
    const merged = new Map((e.bindings ?? []).map((b) => [b.name, b.writes]));
    for (const b of resolve.bindings ?? [])
      merged.set(b.name, (merged.get(b.name) ?? false) || b.writes);
    return { ...e, bindings: [...merged].map(([name, writes]) => ({ name, writes })) };
  });
}

export function atomicFallbackOf(
  m: ModuleDecl,
  pack: (fallback: ModuleDecl) => Pack,
): { readonly atomicFallback?: PackAtomicFallback } {
  if (!usesAtomicVec2u(m)) return {};
  const r = atomicFallback(m);
  if ('none' in r) return { atomicFallback: r };
  inheritSpellings(r.module, m);
  const p = pack(r.module);
  const byName = new Map(p.entries.map((e) => [e.name, e]));
  const resolves = new Map(
    Object.entries(r.log.entries).map(([k, v]) => [k, byName.get(v.resolve)!]),
  );
  const names = new Set(Object.values(r.log.entries).map((v) => v.resolve));
  return {
    atomicFallback: {
      wgsl: p.wgsl,
      bindings: p.bindings,
      entries: withResolveBindings(
        p.entries.filter((e) => !names.has(e.name)),
        resolves,
      ),
      log: {
        ...r.log,
        entries: Object.fromEntries(
          Object.entries(r.log.entries).map(([k, v]) => [
            k,
            { resolve: resolves.get(k)!, perInvocation: v.perInvocation },
          ]),
        ),
      },
    },
  };
}
