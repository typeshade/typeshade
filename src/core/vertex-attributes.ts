import { stageOf, type ModuleDecl } from './ir/index.js';
import { emittedName, spellingsOf } from './spelling-plan.js';
import { glslVertexInputNames } from './backends/glsl/vertex-input-names.js';
import type { GlslEmitOptions } from './backends/glsl/options.js';
import { keyedVertexSlots, type GpuVertexLayout } from './vertex-layout.js';

export function vertexLayouts(
  m: ModuleDecl,
  opts?: GlslEmitOptions,
): ReadonlyMap<string, GpuVertexLayout> {
  const out = new Map<string, GpuVertexLayout>();
  const slots = m.funcs
    .filter((f) => stageOf(f) === 'vertex')
    .map((f) => [f, keyedVertexSlots(f, m.structs)] as const);
  if (slots.every(([, keyed]) => keyed === undefined)) return out;
  const plan = spellingsOf(m);
  const glsl = glslVertexInputNames(m, opts);
  for (const [f, keyed] of slots) {
    if (keyed === undefined) continue;
    out.set(f.name, {
      arrayStride: keyed.arrayStride,
      attributes: keyed.attributes.map((a) => ({
        name: a.name,
        emitted: emittedName(plan.wgsl.members, a.name),
        emittedGlsl: glsl.get(f.name)?.get(a.key) ?? emittedName(plan.glsl.members, a.name),
        location: a.location,
        offset: a.offset,
        format: a.format,
        type: a.type,
      })),
    });
  }
  return out;
}
