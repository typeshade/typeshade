import type { PackBinding } from '../../core/manifest-types.js';
import type { RhiBindLayoutEntry } from '../../rhi/rhi.js';

/** The bind group layout entry of a manifest binding, visible to `visibility` (`STAGE` bits). */
export function layoutEntry(b: PackBinding, visibility: number): RhiBindLayoutEntry {
  const r = b.resource;
  const base = { binding: b.binding, visibility };
  switch (r.resourceKind) {
    case 'uniform-buffer':
      return { ...base, buffer: { type: 'uniform' } };
    case 'storage-buffer':
      return {
        ...base,
        buffer: { type: b.access === 'read_write' ? 'storage' : 'read-only-storage' },
      };
    case 'sampler':
      return {
        ...base,
        sampler: { type: r.samplerComparison === true ? 'comparison' : 'filtering' },
      };
    case 'storage-texture':
      return {
        ...base,
        storageTexture: {
          access: r.storageAccess ?? 'write-only',
          format: r.storageFormat,
          viewDimension: r.textureDim === '2d-ms' ? '2d' : (r.textureDim ?? '2d'),
        },
      };
    case 'texture': {
      // The sample type the manifest gives, from the calls that read the texture (Rule 11.10): an
      // `f32` texture no call pairs with a sampler is 'unfilterable-float', which takes every
      // format 'float' takes and the 32-bit float ones it refuses. A manifest written before it
      // gave one lays a texture out from its element, and a multisampled one 'unfilterable-float',
      // which WebGPU requires since no sampler filters one (#414).
      const sampleType =
        r.sampleType ??
        (r.textureDepth === true
          ? 'depth'
          : r.textureElem === 'u32'
            ? 'uint'
            : r.textureElem === 'i32'
              ? 'sint'
              : r.textureDim === '2d-ms'
                ? 'unfilterable-float'
                : 'float');
      return {
        ...base,
        texture: {
          sampleType,
          viewDimension: r.textureDim === '2d-ms' ? '2d' : (r.textureDim ?? '2d'),
          multisampled: r.textureDim === '2d-ms',
        },
      };
    }
  }
}
