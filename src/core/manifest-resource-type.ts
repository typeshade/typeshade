import type { SamplerState } from './sampler-declaration.js';

/** What a binding holds, in `reflect()`'s own vocabulary (its `BindEntry` fields). */
export interface PackResource {
  readonly resourceKind:
    'uniform-buffer' | 'storage-buffer' | 'texture' | 'storage-texture' | 'sampler';
  readonly structName?: string;
  /** The struct's WGSL spelling (Rule 11.10). */
  readonly structEmitted?: string;
  readonly glslBlock?: string;
  readonly textureDim?: string;
  readonly textureElem?: string;
  readonly storageFormat?: string;
  readonly storageAccess?: string;
  readonly textureDepth?: true;
  /** A sampled texture's `sampleType`, the word its bind group layout takes (change 0028): from
   *  its element and the calls that read it, as `reflect()` reports it. A manifest written
   *  before it carries none, and a reader lays such a texture out from its element. */
  readonly sampleType?: 'float' | 'unfilterable-float' | 'depth' | 'sint' | 'uint';
  readonly samplerComparison?: true;
  readonly textureFormat?: string;
  readonly samplerState?: SamplerState;
}
