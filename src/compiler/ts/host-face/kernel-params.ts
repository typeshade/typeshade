import type { Layout } from '../../../core/host-entry.js';
import type { KernelParam } from '../../../core/host-kernel.js';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import { fnEffectsOf, fnWrites } from '../../../core/passes/effects.js';
import type { HostExport } from '../host-face-contracts.js';
import { hostTypeOf, kernelArrayLayout } from '../host-types.js';
import { collectionKeyOf, keyTypeText, keysOf } from '../key-types.js';
import { addsTo } from './entry-shapes.js';
import type { FaceCtx } from './context.js';
import { never } from './never-export.js';
import { spell } from './spell.js';

export function kernelParams(
  name: string,
  f: FuncDecl,
  c: FaceCtx,
  pushedArrays: ReadonlySet<string>,
): KernelParam[] | HostExport {
  const written = fnEffectsOf(f.name, fnWrites(c.entry.module)).params;
  const params: KernelParam[] = [];
  for (const [at, p] of f.params.entries()) {
    if (p.type.kind === 'texture' || p.type.kind === 'storage-texture') {
      const t = p.type;
      params.push({
        name: p.name,
        k: 'texture',
        s: spell(t),
        ...(t.kind === 'storage-texture'
          ? { storage: { format: t.format, access: t.access } }
          : {}),
      });
      continue;
    }
    if (p.type.kind === 'collection') {
      const keys = keysOf(collectionKeyOf(p.type));
      const value = p.type.value === undefined ? undefined : hostTypeOf(p.type.value, c.structs);
      if (value !== undefined && 'none' in value)
        return never(name, `parameter "${p.name}": ${value.none}`);
      params.push({
        name: p.name,
        k: 'collection',
        key: p.type.key,
        ...(keys !== undefined ? { keys } : {}),
        ...(value !== undefined ? { value } : {}),
        writes: addsTo(f, p.name),
        s:
          keys === undefined
            ? spell(p.type)
            : p.type.value === undefined
              ? `Set<${keyTypeText(keys)}>`
              : `Map<${keyTypeText(keys)}, ${value!.s}>`,
      });
      continue;
    }
    if (p.type.kind === 'array' && p.type.size === undefined) {
      const layout = kernelArrayLayout(p.type, c.structs);
      if ('none' in layout) return never(name, `parameter "${p.name}": ${layout.none}`);
      const keys = p.type.elem.kind === 'scalar' ? keysOf(p.type.elem) : undefined;
      params.push({
        name: p.name,
        k: 'array',
        layout: layout as Layout & { k: 'a' },
        writes: written.has(at),
        s: spell(p.type),
        ...(pushedArrays.has(p.name) ? { pushed: true as const } : {}),
        ...(keys !== undefined ? { keys } : {}),
      });
      continue;
    }
    const t = hostTypeOf(p.type, c.structs);
    if ('none' in t) return never(name, `parameter "${p.name}": ${t.none}`);
    params.push({ name: p.name, k: 'value', type: t });
  }
  return params;
}

export function withArgsFields(
  params: readonly KernelParam[],
  fields: ReadonlyMap<string, string>,
): readonly KernelParam[] {
  return params.map((p) => {
    const field = p.k === 'value' ? fields.get(p.name) : undefined;
    return field === undefined ? p : { ...p, field };
  });
}
