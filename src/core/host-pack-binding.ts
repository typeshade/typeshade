import { isBuffer, isGuard, type DrawBinding, type Layout } from './host-entry.js';
import type { PackBinding, PackLayout } from './manifest-types.js';

export const WORDS: PackLayout = {
  kind: 'array',
  length: null,
  stride: 4,
  element: { kind: 'scalar', type: 'u32' },
};

const DATA_FORMAT = { f32: 'r32float', i32: 'r32sint', u32: 'r32uint' } as const;

export function elemOf(l: Layout): 'f32' | 'i32' | 'u32' {
  while (l.k === 'a') l = l.e;
  const t = l.k === 's' || l.k === 'v' ? l.t : 'f32';
  return t === 'i32' || t === 'u32' ? t : 'f32';
}

const SUPPLIED = new Set(['_fp64', '_console']);

export const slotOf = (b: DrawBinding): string =>
  !isGuard(b) && SUPPLIED.has(b.name) ? `${b.name}$authored` : b.name;

export function packBindingOf(
  b: DrawBinding,
  glsl: string,
  stage: 'fragment' | 'compute' = 'fragment',
  name = slotOf(b),
): PackBinding {
  const at = {
    name,
    emitted: b.name,
    group: b.group,
    binding: b.binding,
    type: b.s,
    stages: [stage],
  };
  if (b.space === 'sampler')
    return { ...at, space: 'handle', resource: { resourceKind: 'sampler' } };
  const named = { ...at, emittedGlsl: glsl };
  if (isBuffer(b))
    return b.space === 'uniform'
      ? { ...named, space: 'uniform', resource: { resourceKind: 'uniform-buffer' }, layout: WORDS }
      : {
          ...named,
          space: 'storage',
          access: b.rw === true ? 'read_write' : 'read',
          resource: { resourceKind: 'storage-buffer' },
          layout: WORDS,
          dataTexture: { format: DATA_FORMAT[elemOf(b.layout)], lanes: 1 },
        };
  if (b.space === 'storage-texture')
    return {
      ...named,
      space: 'handle',
      resource: {
        resourceKind: 'storage-texture',
        storageFormat: b.storage!.format,
        storageAccess: b.storage!.access,
        textureDim: '2d',
      },
    };
  return {
    ...named,
    space: 'handle',
    resource: { resourceKind: 'texture', textureDim: '2d', sampleType: 'float' },
    ...(isGuard(b) ? { injected: true as const } : {}),
  };
}
