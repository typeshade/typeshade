import { renderPart } from '../../compiler/ts/render-part.js';
import { emitGlslStages } from '../../core/backends/glsl.js';
import { stageOf, type FuncDecl, type ModuleDecl } from '../../core/ir/nodes.js';
import { reachFrom } from '../../core/passes/stage-bindings.js';

function withOnly(m: ModuleDecl, entry: FuncDecl): ModuleDecl {
  const { fns, bindings } = reachFrom(m, [entry]);
  return {
    ...m,
    funcs: m.funcs.filter((f) => fns.has(f.name)),
    bindings: m.bindings.filter((b) => bindings.has(b.name)),
  };
}

export function entriesWithNoGlsl(module: ModuleDecl): string[] {
  const drawn = renderPart(module);
  const entriesOf = new Map<string, string[]>();
  for (const entry of drawn.funcs.filter((f) => stageOf(f) !== undefined)) {
    try {
      emitGlslStages(withOnly(drawn, entry));
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      entriesOf.set(why, [...(entriesOf.get(why) ?? []), `'${entry.name}'`]);
    }
  }
  return [...entriesOf].map(
    ([why, names]) => `${names.join(', ')} has no GLSL ES 3.00 program: ${why}`,
  );
}
