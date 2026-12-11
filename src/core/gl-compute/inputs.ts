import type { GlComputeProgram } from '../passes/gl-compute.js';
import { declaresGuard } from './fp64-guard.js';
import type { GlComputeInput } from './types.js';
import { MAX_ROOT_WORDS } from './word-textures.js';
import type { WebGL2RenderingContext } from '../gl-types.js';

function targetOf(gl: WebGL2RenderingContext, dim: '2d-array' | '3d' | 'cube' | undefined): number {
  return dim === '2d-array'
    ? gl.TEXTURE_2D_ARRAY
    : dim === '3d'
      ? gl.TEXTURE_3D
      : dim === 'cube'
        ? gl.TEXTURE_CUBE_MAP
        : gl.TEXTURE_2D;
}

export function resolveInputs(
  gl: WebGL2RenderingContext,
  p: GlComputeProgram,
  input: GlComputeInput,
  groups: number,
) {
  const images = (p.storageTextures ?? []).map((t) => {
    const given = input.storageTextures?.[t.name];
    if (given === undefined)
      throw new Error(`typeshade/webgl2: no storage texture for '${t.name}'`);
    return {
      ...t,
      ...given,
      layers: given.layers ?? 1,
      root: p.roots.findIndex((r) => r.name === t.name),
    };
  });
  const uniformValues: Record<string, unknown> = { ...input.uniforms };
  for (const t of images) uniformValues[t.size] = { s: [t.width, t.height, t.layers, 0] };
  const words = p.roots.map((r) => {
    if (r.space === 'workgroup') return new Uint32Array(r.fixed * groups);
    const image = images.find((t) => t.name === r.name);
    if (image !== undefined) return new Uint32Array(image.width * image.height * image.layers * 4);
    const m = input.memory[r.name];
    if (m === undefined) throw new Error(`typeshade/webgl2: no memory for '${r.name}'`);
    return m;
  });
  p.roots.forEach((r, k) => {
    if (words[k]!.length > MAX_ROOT_WORDS)
      throw new Error(
        `typeshade/webgl2: '${r.name}' holds ${String(words[k]!.length)} words, more than the ${String(MAX_ROOT_WORDS)} a write log key can name`,
      );
  });
  const sampled = (p.textures ?? []).map((t) => {
    const given = input.textures?.[t.name];
    if (given === undefined) throw new Error(`typeshade/webgl2: no texture for '${t.name}'`);
    return { ...given, target: targetOf(gl, t.dim) };
  });
  const guarded = declaresGuard(p.vertex);
  const reads = p.roots.length + 2 + sampled.length + (guarded ? 1 : 0);
  const units = gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) as number;
  if (reads > units)
    throw new Error(
      `typeshade/webgl2: the pass program reads ${String(reads)} textures, more than the ${String(units)} a vertex stage of this context binds`,
    );
  return { images, uniformValues, words, sampled, guarded };
}
