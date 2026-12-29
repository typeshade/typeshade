import { stageOf, type ModuleDecl } from '../../core/ir/nodes.js';
import { isPortableComputeEntry } from '../../core/passes/portable-kernel.js';
import { reachFrom } from '../../core/passes/stage-bindings.js';
import { fnEffectsOf, fnWrites } from '../../core/passes/effects.js';

export function renderPart(m: ModuleDecl): ModuleDecl {
  const entries = m.funcs.filter((f) => stageOf(f) !== undefined);
  const drawn = entries.filter((f) => stageOf(f) !== 'compute' || isPortableComputeEntry(f));
  if (drawn.length === entries.length) return m;
  const reach = reachFrom(m, drawn);
  const writes = fnWrites(m);
  const written = new Set(drawn.flatMap((f) => [...fnEffectsOf(f.name, writes).outside]));
  return {
    ...m,
    funcs: m.funcs.filter((f) => reach.fns.has(f.name)),
    bindings: m.bindings
      .filter((b) => reach.bindings.has(b.name))
      .map((b) =>
        b.space === 'storage' && b.access === 'read_write' && !written.has(b.name)
          ? { ...b, access: 'read' as const }
          : b,
      ),
  };
}
