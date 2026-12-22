import type { Capability } from '../ir/index.js';

export const SOURCE_WITNESSES: Readonly<Partial<Record<Capability, string>>> = {
  subgroups: `"use typeshade";
declare const src: storage<array<u32>>;
declare const out: storage<array<u32>, "read_write">;
@compute([64]) export function cs(gid: builtin<"global_invocation_id">): void {
  out[gid.x] = subgroupAdd(src[gid.x]);
}
`,
  clipDistances: `"use typeshade";
interface Clip {
  pos: builtin<"position">;
  cd: builtin<"clip_distances", array<f32, 4>>;
}
@vertex export function vs(i: builtin<"vertex_index">): Clip {
  return { pos: vec4(0., 0., 0., 1.), cd: array<f32, 4>(1., 1., 1., 1.) };
}
`,
  primitiveIndex: `"use typeshade";
interface V {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@fragment export function fs(v: V, pi: builtin<"primitive_index">): vec4 {
  return vec4(f32(pi), 0., 0., 1.);
}
`,
  dualSourceBlending: `"use typeshade";
interface Dual {
  a: location<0, vec4, { blend_src: 0 }>;
  b: location<0, vec4, { blend_src: 1 }>;
}
interface V {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@fragment export function fs(v: V): Dual {
  const c = vec4(v.uv, 0., 1.);
  return { a: c, b: c };
}
`,
  packed4x8Dot: `"use typeshade";
interface U {
  a: u32;
  b: u32;
}
declare const u: uniform<U>;
interface V {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@fragment export function fs(v: V): vec4 {
  const d = dot4U8Packed(u.a, u.b);
  return vec4(f32(d), 0., 0., 1.);
}
`,
  atomicVec2uMinMax: `"use typeshade";
declare const vis: storage<array<atomic<vec2u>>, "read_write">;
@compute([64]) export function cs(gid: builtin<"global_invocation_id">): void {
  atomicStoreMax(vis[gid.x % 64], vec2u(gid.x, gid.x * 7));
}
`,
  bgra8unormStorage: `"use typeshade";
declare const dst: texture_storage_2d<"bgra8unorm", "write">;
@compute([64, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  textureStore(dst, vec2i(0, 0), vec4(1., 0., 0., 1.));
}
`,
  storageBuffer: `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
@compute([64, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  out[gid.x] = 1.;
}
`,
  compute: `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
@compute([64, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  out[gid.x] = 1.;
}
`,
  msaaTextureLoad: `"use typeshade";
declare const ms: texture_multisampled_2d<f32>;
interface V {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@fragment export function fs(v: V): vec4 {
  return textureLoad(ms, vec2i(0, 0), 0);
}
`,
  storageTexture: `"use typeshade";
declare const dst: texture_storage_2d<"rgba8unorm", "write">;
@compute([64, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  textureStore(dst, vec2i(0, 0), vec4(1., 0., 0., 1.));
}
`,
  texture1d: `"use typeshade";
declare const ramp: texture_1d<f32>;
declare const smp: sampler;
interface V {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@fragment export function fs(v: V): vec4 {
  return textureSampleLevel(ramp, smp, v.uv.x, 0.);
}
`,
  textureCubeArray: `"use typeshade";
declare const envs: texture_cube_array<f32>;
declare const smp: sampler;
interface V {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@fragment export function fs(v: V): vec4 {
  return textureSampleLevel(envs, smp, vec3(0., 0., 1.), 0, 0.);
}
`,
  textureGather: `"use typeshade";
declare const atlas: texture_2d<f32>;
declare const smp: sampler;
interface V {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@fragment export function fs(v: V): vec4 {
  return textureGather(0, atlas, smp, v.uv);
}
`,
};

export const NO_SOURCE_WITNESS: Readonly<
  Partial<Record<Capability, { readonly reason: string; readonly probe?: string }>>
> = {
  f16: {
    reason:
      'no f16 value type — `Scalar` is f32|i32|u32|bool (ir/types.ts); deferred by docs/roadmap.md, After 1.0, row "`f16` and the `h` vectors", and filed as #153',
    probe: `"use typeshade";
export function f(): f32 {
  const a: f16 = 1.;
  return f32(a);
}
`,
  },
  multiview: {
    reason:
      'directive-only — `@builtin("view_index")` has no spelling and `layout(num_views = N) in;` none at all; the builtin half rides #146',
    probe: `"use typeshade";
class Clip {
  @builtin("position") pos: vec4;
}
@vertex
export function vs(@builtin("view_index") vi: u32): Clip {
  return { pos: vec4(f32(vi), 0., 0., 1.) };
}
`,
  },
  floatRenderTarget: {
    reason: 'host-only: a device feature about the render-target FORMAT, which no module implies',
  },
  float32Blend: {
    reason: 'host-only: a device feature about BLENDING an f32 target, which no module implies',
  },
  float32Filterable: {
    reason: 'host-only: a device feature about FILTERING an f32 texture, which no module implies',
  },
};
