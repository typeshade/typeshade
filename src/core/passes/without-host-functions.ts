import type { FuncDecl, ModuleDecl } from '../ir/nodes.js';
import { stageOf } from '../ir/nodes.js';
import { withoutKernels } from '../ir/kernels.js';
import { bodyHasRaw } from './opt/expr-utils.js';
import { reachFrom } from './stage-bindings.js';

const takesHostObject = (f: FuncDecl): boolean =>
  stageOf(f) === undefined &&
  f.params.some(
    (p) => p.type.kind === 'collection' || (p.type.kind === 'array' && p.type.size === undefined),
  );

export function withoutHostFunctions(authored: ModuleDecl): ModuleDecl {
  const m = withoutKernels(authored);
  if (!m.funcs.some(takesHostObject) || m.funcs.some((f) => bodyHasRaw(f.body))) return m;
  const callers = m.funcs.filter((f) => !takesHostObject(f));
  const reached = reachFrom(m, callers).fns;
  return { ...m, funcs: m.funcs.filter((f) => reached.has(f.name)) };
}
