import { renderPart } from '../../compiler/ts/render-part.js';
import { UnsupportedFeatureError } from '../../core/backend.js';
import { emitGlslStages } from '../../core/backends/glsl.js';
import { stageOf, type FuncDecl, type ModuleDecl } from '../../core/ir/nodes.js';
import { reachFrom } from '../../core/passes/stage-bindings.js';

function refusalOf(m: ModuleDecl, entries: readonly FuncDecl[]): unknown {
  const { fns, bindings } = reachFrom(m, entries);
  try {
    emitGlslStages({
      ...m,
      funcs: m.funcs.filter((f) => fns.has(f.name)),
      bindings: m.bindings.filter((b) => bindings.has(b.name)),
    });
    return undefined;
  } catch (e) {
    return e;
  }
}

function refusalWithEach(
  m: ModuleDecl,
  fragment: FuncDecl,
  vertices: readonly FuncDecl[],
): unknown {
  let refusal: unknown;
  for (const vertex of vertices) {
    const pair = refusalOf(m, [vertex, fragment]);
    if (pair === undefined) return undefined;
    if (pair instanceof UnsupportedFeatureError) refusal ??= pair;
  }
  return refusal;
}

export function entriesWithNoGlsl(module: ModuleDecl): string[] {
  const m = renderPart(module);
  const entries = m.funcs.filter((f) => stageOf(f) !== undefined);
  const refusals = new Map(entries.map((f) => [f, refusalOf(m, [f])]));
  const emitted = entries.filter((f) => refusals.get(f) === undefined);
  const vertices = emitted.filter((f) => stageOf(f) === 'vertex');
  for (const fragment of emitted.filter((f) => stageOf(f) === 'fragment'))
    refusals.set(fragment, refusalWithEach(m, fragment, vertices));
  const namesOf = new Map<string, string[]>();
  for (const [entry, refusal] of refusals) {
    if (refusal === undefined) continue;
    const why = refusal instanceof Error ? refusal.message : String(refusal);
    namesOf.set(why, [...(namesOf.get(why) ?? []), `'${entry.name}'`]);
  }
  return [...namesOf].map(
    ([why, names]) => `no GLSL ES 3.00 program for ${names.join(', ')}: ${why}`,
  );
}
