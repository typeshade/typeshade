// Implements: Rule 11.8 (docs/language-design.md; traced in reqs/).

import type { ModuleDecl, StructDecl } from '../ir/index.js';
import { stageOf } from '../ir/index.js';
import { u32T } from '../ir/types.js';
import { reachFrom } from './stage-bindings.js';
import { DEFAULT_STORAGE_BUFFERS_PER_STAGE } from './console-buffer.js';
import { usesAtomicVec2u } from './required-caps.js';
import { FALLBACK_NAMES } from './atomic-fallback/names.js';
import { pushFn, resolveEntry, resolveName } from './atomic-fallback/resolve.js';
import { refusalFor, requestsOf, rewriteSites } from './atomic-fallback/sites.js';
import { retypeType } from './atomic-fallback/builders.js';
import { markMade } from '../ir/made.js';

export {
  FALLBACK_NAMES,
  REQUEST_WORDS,
  LOG_HEADER_BYTES,
  RESOLVE_WORKGROUP,
} from './atomic-fallback/names.js';

export interface AtomicFallbackNames {
  readonly group: number;
  readonly binding: number;
  readonly entries: Readonly<
    Record<string, { readonly resolve: string; readonly perInvocation: number }>
  >;
}

export type AtomicFallbackResult =
  { readonly module: ModuleDecl; readonly log: AtomicFallbackNames } | { readonly none: string };

const retypeStruct = (s: StructDecl): StructDecl => ({
  ...s,
  fields: s.fields.map((f) => ({ ...f, type: retypeType(f.type) })),
});

export function atomicFallback(m: ModuleDecl): AtomicFallbackResult {
  const taken = [
    ...m.bindings.map((b) => b.name),
    ...m.structs.map((s) => s.name),
    ...m.funcs.map((f) => f.name),
  ].find(
    (n) => n === FALLBACK_NAMES.binding || n === FALLBACK_NAMES.struct || n === FALLBACK_NAMES.push,
  );
  if (taken !== undefined)
    return { none: `the module declares "${taken}", a name the request log takes` };
  const rewritten = rewriteSites(m);
  if ('none' in rewritten) return rewritten;
  const reachable = { ...m, funcs: rewritten.funcs };
  const requests = requestsOf(reachable);
  const refused = refusalFor(reachable, rewritten, requests);
  if (refused !== undefined) return { none: refused };

  const entries: Record<string, { resolve: string; perInvocation: number }> = {};
  const resolves = [];
  for (const f of rewritten.funcs) {
    if (stageOf(f) !== 'compute') continue;
    const reach = reachFrom(reachable, [f]);
    const ids = new Set([...reach.fns].flatMap((n) => [...(rewritten.classesOf.get(n) ?? [])]));
    if (ids.size === 0) continue;
    const full = m.bindings.filter(
      (b) => b.space === 'storage' && reach.bindings.has(b.name),
    ).length;
    if (full >= DEFAULT_STORAGE_BUFFERS_PER_STAGE)
      return {
        none: `the entry "${f.name}" already binds ${full} storage buffers, and the request log is one more than WebGPU's default limit for a stage allows; this is not supported yet`,
      };
    const classes = rewritten.classes.filter((c) => ids.has(c.id));
    resolves.push(resolveEntry(f.name, classes));
    entries[f.name] = { resolve: resolveName(f.name), perInvocation: requests.get(f.name) ?? 0 };
  }
  const g0 = m.bindings.filter((b) => b.group === 0);
  const binding = g0.length > 0 ? Math.max(...g0.map((b) => b.binding)) + 1 : 0;
  const module: ModuleDecl = {
    ...m,
    structs: [
      ...m.structs.map(retypeStruct),
      {
        name: FALLBACK_NAMES.struct,
        fields: [
          { name: 'count', type: { kind: 'atomic', elem: 'u32' } },
          { name: 'data', type: { kind: 'array', elem: u32T } },
        ],
      },
    ],
    bindings: [
      ...m.bindings.map((b) => ({ ...b, type: retypeType(b.type) })),
      {
        group: 0,
        binding,
        name: FALLBACK_NAMES.binding,
        space: 'storage',
        access: 'read_write',
        type: { kind: 'struct', name: FALLBACK_NAMES.struct },
      },
    ],
    funcs: [markMade(pushFn()), ...rewritten.funcs, ...resolves],
  };
  return { module, log: { group: 0, binding, entries } };
}

export function needsAtomicFallback(m: ModuleDecl): boolean {
  return usesAtomicVec2u(m);
}
