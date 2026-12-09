import type { ModuleDecl } from '../ir/index.js';
import { entryTexturePairs } from '../passes/texture-pairs.js';

/** One texture and the sampler an entry's calls pair it with (Rule 11.10). GLSL ES 3.00 fuses the
 *  sampler into the texture's own uniform, so a plain consumer reads the pairs here and sets the
 *  sampler state on the texture's `glsl` uniform.
 *
 *  A row exists for each (entry, texture, sampler) triple that the calls of an entry make,
 *  through a helper's parameters and a `let` alias as well. A depth texture pairs with its
 *  comparison sampler. A pair that two entries make has two rows. A texture that is only loaded
 *  and a sampler that no call uses have no row.
 *
 *  Exported from `typeshade`.
 */
export interface SamplerPair {
  /** The authored name of the entry whose calls make the pair. Absent for a module with no
   *  entry, which is read whole. */
  readonly entry?: string;
  /** The texture binding's authored name. */
  readonly texture: string;
  /** The sampler binding's authored name. A sampler has no GLSL name of its own
   *  ({@link BindEntry.emittedGlsl}). */
  readonly sampler: string;
  /** The combined uniform the GLSL declares for the pair: the texture binding's
   *  `emittedGlsl`. Absent on each row of a texture that has two samplers in one entry, since the
   *  GLSL emit refuses that entry and declares no uniform for it. */
  readonly glsl?: string;
}

export function samplerPairsOf(
  m: ModuleDecl,
  glslOf: ReadonlyMap<string, string>,
): { readonly pairs: readonly SamplerPair[]; readonly unknown: boolean } {
  const { entries, unknown } = entryTexturePairs(m);
  const pairs: SamplerPair[] = [];
  for (const { entry, pairs: byTexture } of entries)
    for (const [texture, samplers] of byTexture)
      for (const sampler of samplers)
        pairs.push({
          ...(entry !== undefined ? { entry } : {}),
          texture,
          sampler,
          ...(samplers.size === 1 ? { glsl: glslOf.get(texture)! } : {}),
        });
  return { pairs, unknown };
}
