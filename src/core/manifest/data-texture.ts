import type { BindingDecl, StructDecl } from '../ir/nodes.js';
import type { ShaderType } from '../ir/types.js';
import { typeLayout } from '../reflect.js';
import { glslDataTextureOf } from '../glsl-data-texture.js';
import type { PackDataTexture } from '../manifest-types.js';
import { roundUp } from './layout.js';

const FORMATS = { r32f: 'r32float', r32ui: 'r32uint', r32i: 'r32sint' } as const;

const isLane = (t: ShaderType): boolean =>
  (t.kind === 'scalar' && t.scalar !== 'bool') ||
  (t.kind === 'vec' && t.elem === 'f32') ||
  t.kind === 'f64' ||
  t.kind === 'vec64';

export function dataTextureOf(
  b: BindingDecl,
  structs: ReadonlyMap<string, StructDecl>,
): PackDataTexture | undefined {
  if (b.space !== 'storage' || b.access === 'read_write' || b.type.kind !== 'array')
    return undefined;
  const { elem } = b.type;
  const lanes = elem.kind === 'struct' ? structs.get(elem.name)?.fields.map((f) => f.type) : [elem];
  const format = glslDataTextureOf(b.type, structs);
  if (format === undefined || !lanes?.every(isLane)) return undefined;
  const { size, align } = typeLayout(elem, 'std430', structs);
  return { format: FORMATS[format], lanes: roundUp(size, align) / 4 };
}
