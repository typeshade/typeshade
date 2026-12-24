import { renderPart } from '../../compiler/ts/render-part.js';
import { emitGlslStages } from '../../core/backends/glsl.js';
import { stageOf, type FuncDecl, type ModuleDecl } from '../../core/ir/nodes.js';
import { reachFrom } from '../../core/passes/stage-bindings.js';

function refusalOf(m: ModuleDecl, entries: readonly FuncDecl[]): string | undefined {
  const { fns, bindings } = reachFrom(m, entries);
  try {
    emitGlslStages({
      ...m,
      funcs: m.funcs.filter((f) => fns.has(f.name)),
      bindings: m.bindings.filter((b) => bindings.has(b.name)),
    });
    return undefined;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

function refusalWithEach(
  m: ModuleDecl,
  entry: FuncDecl,
  partners: readonly FuncDecl[],
): string | undefined {
  let first: string | undefined;
  for (const partner of partners) {
    const why = refusalOf(m, [entry, partner]);
    if (why === undefined) return undefined;
    first ??= why;
  }
  return first;
}

export function entriesWithNoGlsl(module: ModuleDecl): string[] {
  const m = renderPart(module);
  const entries = m.funcs.filter((f) => stageOf(f) !== undefined);
  const refusals = new Map(entries.map((f) => [f, refusalOf(m, [f])]));
  const emitted = entries.filter((f) => refusals.get(f) === undefined);
  for (const entry of emitted) {
    const partners = emitted.filter((f) => stageOf(f) !== stageOf(entry));
    refusals.set(entry, refusalWithEach(m, entry, partners));
  }
  const namesOf = new Map<string, string[]>();
  for (const [entry, why] of refusals)
    if (why !== undefined) namesOf.set(why, [...(namesOf.get(why) ?? []), `'${entry.name}'`]);
  return [...namesOf].map(
    ([why, names]) => `no GLSL ES 3.00 program for ${names.join(', ')}: ${why}`,
  );
}
