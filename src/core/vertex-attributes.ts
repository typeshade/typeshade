import { stageOf, type ModuleDecl } from './ir/index.js';
import { emittedName, spellingsOf } from './spelling-plan.js';
import { glslEntryNames, type GlslEntryNames } from './backends/glsl/entry-names.js';
import type { GlslEmitOptions } from './backends/glsl/options.js';
import { keyedVertexSlots, type GpuVertexLayout } from './vertex-layout.js';

const glslNameOf = (name: string | undefined): { emittedGlsl?: string } =>
  name === undefined ? {} : { emittedGlsl: name };

export function vertexLayouts(
  m: ModuleDecl,
  opts?: GlslEmitOptions,
  names: ReadonlyMap<string, GlslEntryNames> = glslEntryNames(m, opts),
): ReadonlyMap<string, GpuVertexLayout> {
  const out = new Map<string, GpuVertexLayout>();
  const slots = m.funcs
    .filter((f) => stageOf(f) === 'vertex')
    .map((f) => [f, keyedVertexSlots(f, m.structs)] as const);
  if (slots.every(([, keyed]) => keyed === undefined)) return out;
  const plan = spellingsOf(m);
  for (const [f, keyed] of slots) {
    if (keyed === undefined) continue;
    out.set(f.name, {
      arrayStride: keyed.arrayStride,
      attributes: keyed.attributes.map((a) => ({
        name: a.name,
        emitted: emittedName(plan.wgsl.members, a.name),
        ...glslNameOf(names.get(f.name)?.attributes.get(a.key)),
        location: a.location,
        offset: a.offset,
        format: a.format,
        type: a.type,
      })),
    });
  }
  return out;
}
