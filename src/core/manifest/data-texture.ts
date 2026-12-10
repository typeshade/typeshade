import type { BindingDecl, StructDecl } from '../ir/nodes.js';
import type { ShaderType } from '../ir/types.js';
import { typeLayout } from '../reflect.js';
import type { PackDataTexture } from '../manifest-types.js';
import { roundUp } from './layout.js';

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
