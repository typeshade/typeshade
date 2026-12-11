import type { ModuleDecl } from '../../ir/nodes.js';
import type { ShaderType } from '../../ir/types.js';
import { typeKey } from '../../ir/types.js';
import { reachFrom } from '../stage-bindings.js';
import { texturePairs } from '../texture-pairs.js';
import { GlComputeError, type GlTexture } from './constants.js';

// Why: GLSL ES 3.00 reads every sampler a fragment stage reads in a vertex stage as well; a 1D,
// cube array or multisampled texture is not supported yet on the WebGL2 tier (Rule 10.5).
function glUnbound(t: ShaderType): string | undefined {
  switch (t.kind) {
    case 'sampler':
    case 'sampler-comparison':
      return undefined;
    case 'texture':
    case 'depth-texture':
      return t.dim === '2d' || t.dim === '2d-array' || t.dim === 'cube' || t.dim === '3d'
        ? undefined
        : 'which is not supported yet on the WebGL2 tier (Rule 10.5)';
    case 'storage-texture':
      return undefined;
    default:
      return undefined;
  }
}

export const isHandle = (t: ShaderType): boolean =>
  t.kind === 'texture' ||
  t.kind === 'storage-texture' ||
  t.kind === 'depth-texture' ||
  t.kind === 'sampler' ||
  t.kind === 'sampler-comparison';

export function glslSamplerOf(t: GlTexture): string {
  const dim = { '2d': '2D', '2d-array': '2DArray', '3d': '3D', cube: 'Cube' }[t.dim ?? '2d'];
  if (t.sample === 'depth') return `sampler${dim}Shadow`;
  return `${t.sample === 'uint' ? 'u' : t.sample === 'sint' ? 'i' : ''}sampler${dim}`;
}

export function sampledTextures(m: ModuleDecl, entry: string): GlTexture[] {
  const decl = m.funcs.find((f) => f.name === entry);
  if (decl === undefined) return [];
  const reach = reachFrom(m, [decl]);
  const handles = m.bindings.filter((b) => reach.bindings.has(b.name) && isHandle(b.type));
  for (const b of handles) {
    const why = glUnbound(b.type);
    if (why !== undefined)
      throw new GlComputeError(`it reaches the ${typeKey(b.type)} "${b.name}", ${why}`);
  }
  const byName = new Map(m.funcs.map((f) => [f.name, f]));
  const pairs = texturePairs(
    reach.fns,
    byName,
    new Set(byName.keys()),
    new Set(m.bindings.map((b) => b.name)),
    true,
  );
  const out: GlTexture[] = [];
  for (const b of handles) {
    if (b.type.kind !== 'texture' && b.type.kind !== 'depth-texture') continue;
    const with_ = [...(pairs.get(b.name) ?? [])];
    if (with_.length > 1)
      throw new GlComputeError(
        `it samples "${b.name}" with ${with_.map((n) => `"${n}"`).join(' and ')}, and a texture with more than one sampler is not supported yet on the WebGL2 tier`,
      );
    const t = b.type;
    const dim = t.dim as '2d' | '2d-array' | '3d' | 'cube';
    out.push({
      name: b.name,
      sampler: with_[0] ?? null,
      sample:
        t.kind === 'depth-texture'
          ? 'depth'
          : t.elem === 'i32'
            ? 'sint'
            : t.elem === 'u32'
              ? 'uint'
              : 'float',
      ...(dim === '2d' ? {} : { dim }),
    });
  }
  return out;
}

export function assertSamplersDeclared(
  vertex: string,
  sampled: readonly GlTexture[],
  samplerNames: ReadonlyMap<string, string>,
): void {
  for (const t of sampled) {
    const type = glslSamplerOf(t);
    const at = samplerNames.get(t.name)!;
    if (!new RegExp(`uniform (?:\\w+ )*${type} ${at};`).test(vertex))
      throw new GlComputeError(`its GLSL declares no ${type} for "${t.name}"`);
  }
}
