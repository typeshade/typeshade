import type { FuncDecl, StructDecl } from '../ir/nodes.js';
import type { ShaderType } from '../ir/types.js';

export const isHandle = (t: ShaderType): boolean =>
  t.kind === 'texture' ||
  t.kind === 'storage-texture' ||
  t.kind === 'depth-texture' ||
  t.kind === 'sampler' ||
  t.kind === 'sampler-comparison';

export function structsWithHandles(structs: readonly StructDecl[]): ReadonlySet<string> {
  const found = new Set<string>();
  for (let before = -1; before < found.size;) {
    before = found.size;
    for (const { name, fields } of structs)
      if (fields.some((f) => holdsHandle(f.type, found))) found.add(name);
  }
  return found;
}

export const holdsHandle = (t: ShaderType, holders: ReadonlySet<string>): boolean => {
  if (t.kind === 'array') return holdsHandle(t.elem, holders);
  return t.kind === 'struct' ? holders.has(t.name) : isHandle(t);
};

export const isMemoryName = (t: ShaderType): boolean => isHandle(t) || t.kind === 'collection';

export const namesCallerMemory = ({ type, mode }: FuncDecl['params'][number]): boolean =>
  mode === 'inout' ||
  isMemoryName(type) ||
  (type.kind === 'array' && type.size === undefined) ||
  type.kind === 'atomic';
