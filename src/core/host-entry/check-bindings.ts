// Implements: Rule 8.21
import type { DrawBinding, EntryBinding, GpuBuffer } from '../host-entry.js';
import { ProjectedInputView, projectionOf } from '../host-input-projection.js';
import { boxed, isBuffer, isGuard } from './binding-kinds.js';
import { imageOf, samplingOf, type Image, type Sampling } from './image-source.js';
import { Misfit, bulkOf, byteSize, describe, flatWidth, pack } from './layout.js';

export interface Checked {
  readonly values: Record<string, unknown>;
  readonly images: Map<string, Image>;
  readonly samplers: Map<string, Sampling>;
  readonly onDevice?: ReadonlyMap<string, GpuBuffer>;
}

function flatResident(b: EntryBinding, residents: ReadonlySet<string>): boolean {
  return (
    residents.has(b.name) &&
    b.layout.k === 'a' &&
    b.layout.n === null &&
    flatWidth(b.layout.e) !== undefined
  );
}

export function checkBindings(
  e: { readonly name: string; readonly bindings: readonly DrawBinding[] },
  v: unknown,
  residents: ReadonlySet<string> = new Set(),
): Checked {
  if (typeof v !== 'object' || v === null || Array.isArray(v))
    throw new TypeError(
      `${e.name}(): "bindings" is an object of the entry's bindings; got ${describe(v)}.`,
    );
  const o = v as Record<string, unknown>;
  // Why: the runtime supplies the `_fp64` guard, so the host's object does not name it.
  const names = new Set(e.bindings.filter((b) => !isGuard(b)).map((b) => b.name));
  for (const k of Object.keys(o))
    if (!names.has(k))
      throw new TypeError(
        `${e.name}(): the entry reaches no binding "${k}"; it takes ${[...names].map((n) => `"${n}"`).join(', ') || 'none'}.`,
      );
  const checked: Checked = { values: o, images: new Map(), samplers: new Map() };
  for (const b of e.bindings) {
    if (isGuard(b)) continue;
    if (!(b.name in o) && b.space !== 'sampler')
      throw new TypeError(`${e.name}(): binding "${b.name}" (${b.s}) is missing.`);
    if (!isBuffer(b)) {
      const got = b.space === 'texture' ? imageOf(o[b.name]) : samplingOf(o[b.name]);
      if (typeof got === 'string')
        throw new TypeError(`${e.name}(): binding "${b.name}" (${b.s}): ${got}.`);
      if (b.space === 'texture') checked.images.set(b.name, got as Image);
      else checked.samplers.set(b.name, got as Sampling);
      continue;
    }
    try {
      const size = byteSize(b.layout, o[b.name], '');
      if (!flatResident(b, residents) && bulkOf(b.layout, o[b.name]) === undefined)
        pack(
          new DataView(new ArrayBuffer(Math.max(4, size))),
          0,
          b.layout,
          o[b.name],
          '',
          boxed(b),
        );
    } catch (err) {
      if (!(err instanceof Misfit)) throw err;
      const at = err.path === '' ? '' : `at ${err.path}, `;
      throw new TypeError(`${e.name}(): binding "${b.name}" (${b.s}): ${at}${err.problem}.`);
    }
  }
  return checked;
}

export function packed(b: EntryBinding, v: unknown): ArrayBuffer {
  const projection = projectionOf(b.layout);
  if (projection !== undefined && b.layout.k === 'a') {
    const logicalBytes = byteSize(projection.logical, v, '');
    const bytes = new ArrayBuffer((logicalBytes / projection.logical.st) * b.layout.st);
    pack(
      new ProjectedInputView(bytes, projection.logical.st, b.layout.st, projection.offsets),
      0,
      projection.logical,
      v,
      '',
      boxed(b),
    );
    return bytes;
  }
  // Why: WGSL's arrayLength is the bound size over the stride, so a storage buffer is not padded.
  const size = byteSize(b.layout, v, '');
  const bytes = new ArrayBuffer(
    b.space === 'uniform' ? Math.max(16, Math.ceil(size / 16) * 16) : size,
  );
  pack(new DataView(bytes), 0, b.layout, v, '', boxed(b));
  return bytes;
}
