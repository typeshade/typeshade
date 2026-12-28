import type { BindingDecl } from '../ir/index.js';
import type { TargetSpellings } from '../spelling-plan.js';
import { isBareBlockType, isModuleOwnedStructUniform } from '../spelling-uniform-blocks.js';

export function glslBlockOf(
  b: BindingDecl,
  glsl: TargetSpellings,
): { glslBlock: string } | Record<string, never> {
  if (b.space !== 'uniform') return {};
  if (b.owner === 'host')
    return b.type.kind === 'struct' && (b.glsl ?? 'std140-block') === 'std140-block'
      ? { glslBlock: b.type.name }
      : {};
  const planned = glsl.uniformBlocks.get(b.name);
  return planned !== undefined &&
    (isModuleOwnedStructUniform(b) || b.type.kind === 'f64' || isBareBlockType(b.type))
    ? { glslBlock: planned.block }
    : {};
}
