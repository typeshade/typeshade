import type { SamplerState } from './sampler-declaration.js';

export interface PackResource {
  readonly resourceKind:
    'uniform-buffer' | 'storage-buffer' | 'texture' | 'storage-texture' | 'sampler';
  readonly structName?: string;
  readonly structEmitted?: string;
  readonly glslBlock?: string;
  readonly textureDim?: string;
  readonly textureElem?: string;
  readonly storageFormat?: string;
  readonly storageAccess?: string;
  readonly textureDepth?: true;
  // Why: a manifest written before change 0028 carries no sampleType, and a reader lays such a
  // texture out from its element.
  readonly sampleType?: 'float' | 'unfilterable-float' | 'depth' | 'sint' | 'uint';
  readonly samplerComparison?: true;
  readonly textureFormat?: string;
  readonly samplerState?: SamplerState;
}
