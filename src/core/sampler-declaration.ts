import type { Interpolation } from './reflect/interpolation.js';

// Why: the API-surface snapshot prints a union in the order its literals were created. Spelling
// 'linear' through `Interpolation` keeps the printed order of `Interpolation` as it was.
type FilterMode = 'nearest' | Extract<Interpolation[0], 'linear'>;

/** The state of a sampler, spelled as `GPUSamplerDescriptor` spells its members, so a host
 *  passes it to `createSampler` unchanged. `reflect()` reports every member but `compare`, which
 *  only a comparison sampler has (change 0181).
 *
 *  Exported from `typeshade`, `typeshade/compiler`. */
export interface SamplerState {
  readonly magFilter: FilterMode;
  readonly minFilter: FilterMode;
  readonly mipmapFilter: FilterMode;
  readonly addressModeU: 'clamp-to-edge' | 'repeat' | 'mirror-repeat';
  readonly addressModeV: 'clamp-to-edge' | 'repeat' | 'mirror-repeat';
  readonly addressModeW: 'clamp-to-edge' | 'repeat' | 'mirror-repeat';
  readonly lodMinClamp: number;
  readonly lodMaxClamp: number;
  readonly maxAnisotropy: number;
  readonly compare?:
    | 'never'
    | 'always'
    | 'less'
    | 'equal'
    | 'less-equal'
    | 'greater'
    | 'not-equal'
    | 'greater-equal';
}

export type OptionalSamplerState = { [K in keyof SamplerState]?: SamplerState[K] | undefined };

/** What a host declares about one resource beside the shader (change 0181): `format` for a
 *  sampled texture, a `GPUTextureFormat` string, or any member of {@link SamplerState} for a
 *  sampler, which `compile()` fills with WebGPU's defaults. `compile()` refuses a declaration
 *  that does not fit the binding it names.
 *
 *  Exported from `typeshade`, `typeshade/compiler`. */
export interface ResourceDeclaration extends OptionalSamplerState {
  readonly format?: string | undefined;
}
