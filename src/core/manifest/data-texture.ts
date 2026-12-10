import type { BindingDecl, StructDecl } from '../ir/nodes.js';
import type { ShaderType } from '../ir/types.js';
import { typeLayout } from '../reflect.js';
import type { PackDataTexture } from '../manifest-types.js';
import { roundUp } from './layout.js';

/** The data texture a read-only storage array becomes in GLSL ES 3.00, as the GLSL writer's
 *  storage emulation lowers it: `array<f32>` one `r32float` lane, `array<vecN<f32>>` its std430
 *  stride in lanes, `array<u32>` and `array<i32>` one typed lane, and an array of structs of
 *  `f32`, `u32` and `vecN<f32>` fields its std430 stride in `r32float` lanes, a `u32` bit-cast. */
export function dataTextureOf(
  b: BindingDecl,
  structs: ReadonlyMap<string, StructDecl>,
): PackDataTexture | undefined {
  if (b.space !== 'storage' || b.access === 'read_write' || b.type.kind !== 'array')
    return undefined;
  const e = b.type.elem;
  if (e.kind === 'scalar') {
    if (e.scalar === 'f32') return { format: 'r32float', lanes: 1 };
    if (e.scalar === 'u32') return { format: 'r32uint', lanes: 1 };
    if (e.scalar === 'i32') return { format: 'r32sint', lanes: 1 };
    return undefined;
  }
  if (e.kind === 'vec' && e.elem === 'f32') return { format: 'r32float', lanes: e.n < 3 ? e.n : 4 };
  if (e.kind === 'struct') {
    const decl = structs.get(e.name);
    if (decl === undefined) return undefined;
    const lane = (t: ShaderType): boolean =>
      (t.kind === 'scalar' && (t.scalar === 'f32' || t.scalar === 'u32')) ||
      (t.kind === 'vec' && t.elem === 'f32');
    if (!decl.fields.every((f) => lane(f.type))) return undefined;
    const { size, align } = typeLayout(e, 'std430', structs);
    return { format: 'r32float', lanes: roundUp(size, align) / 4 };
  }
  return undefined;
}
