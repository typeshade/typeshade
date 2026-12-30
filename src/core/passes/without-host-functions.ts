import type { FuncDecl, ModuleDecl } from '../ir/nodes.js';
import { stageOf } from '../ir/nodes.js';
import { withoutKernels } from '../ir/kernels.js';
import { holdsHandle, structsWithHandles } from './caller-memory.js';
import { keepsHandle } from './held-handles.js';
import { bodyHasRaw } from './opt/expr-utils.js';
import { reachFrom } from './stage-bindings.js';

const takesHostObject = (f: FuncDecl): boolean =>
  f.params.some(
    (p) => p.type.kind === 'collection' || (p.type.kind === 'array' && p.type.size === undefined),
  );

export function withoutHostFunctions(authored: ModuleDecl): ModuleDecl {
  const kept = withoutKernels(authored);
  const holders = structsWithHandles(kept.structs);
  const m =
    holders.size === 0
      ? kept
      : {
          ...kept,
          structs: kept.structs.filter((s) => !holders.has(s.name)),
          ...(kept.vars && { vars: kept.vars.filter((v) => !holdsHandle(v.type, holders)) }),
        };
  const keeping = m.funcs.filter((f) => keepsHandle(f, holders)).map((f) => f.name);
  const reachesOne = (f: FuncDecl): boolean => {
    const { fns } = reachFrom(m, [f]);
    return keeping.some((name) => fns.has(name));
  };
  const staysOnHost = (f: FuncDecl): boolean =>
    stageOf(f) === undefined && (takesHostObject(f) || (keeping.length > 0 && reachesOne(f)));
  if (!m.funcs.some(staysOnHost) || m.funcs.some((f) => bodyHasRaw(f.body))) return m;
  const reached = reachFrom(
    m,
    m.funcs.filter((f) => !staysOnHost(f)),
  ).fns;
  return { ...m, funcs: m.funcs.filter((f) => reached.has(f.name)) };
}
