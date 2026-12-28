import type { Pack } from '../src/runtime.js';

export const SIZE = [5, 3, 4] as const;

export const FILL_WORKGROUPS = [2, 1, 6] as const;

export const FILL = `"use typeshade";
declare const c: texture_storage_3d<"rgba16float", "read">;
declare const v: texture_storage_3d<"rgba16float", "write">;
declare const l: texture_storage_3d<"rgba16float", "write">;
@compute([4, 4, 1]) export function fill(gid: builtin<"global_invocation_id">): void {
  textureStore(v, gid, textureLoad(c, gid + vec3u(1)));
  textureStore(l, vec3i(gid), vec4(vec3f(textureDimensions(c)), 1.));
}
`;

export const PROBE_AT = [2, 1, 1] as const;

export const PROBE = `"use typeshade";
declare const written: texture_3d<f32>;
declare const sizes: texture_3d<f32>;
declare const linear: sampler;
declare const out: storage<array<vec4>, "read_write">;
@compute([64]) export function probe(li: builtin<"local_invocation_index">): void {
  if (li < 60) {
    const at = vec3i(i32(li % 5), i32(li / 5 % 3), i32(li / 15));
    out[li] = textureLoad(written, at, 0);
    out[li + 60] = textureLoad(sizes, at, 0);
  } else if (li == 60) {
    out[120] = textureSampleLevel(written, linear, vec3(2.5 / 5., 1.5 / 3., 2. / 4.), 0.);
  }
}
`;

export interface VolumePair {
  readonly name: string;
  readonly format: string;
  readonly wgsl: string;
  readonly loads: boolean;
}

export interface VolumeInput {
  readonly fill: Pack;
  readonly probe: Pack;
  readonly pairs: readonly VolumePair[];
}

export interface VolumeTier {
  readonly written: number[];
  readonly sizes: number[];
  readonly sampled?: number[];
  readonly errors: string[];
}

export interface VolumeReport {
  readonly webgpu: VolumeTier;
  readonly webgl2: VolumeTier;
  readonly pairs: readonly {
    readonly name: string;
    readonly error?: string;
    readonly skipped?: string;
  }[];
}
