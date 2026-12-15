import type { CapProfile } from '../../backend.js';

export const WGSL_CAP_PROFILE = {
  storageBuffer: {},
  compute: {},
  msaaTextureLoad: {},
  storageTexture: {},
  bgra8unormStorage: { hostFeature: 'bgra8unorm-storage' },
  // Why: Tint refuses `enable packed_4x8_integer_dot_product;` as not an extension. It is a WGSL
  // language feature, so the row carries no directive and no device feature.
  packed4x8Dot: {},
  atomicVec2uMinMax: { directive: 'atomic_vec2u_min_max', hostFeature: 'atomic-vec2u-min-max' },
  texture1d: {},
  textureCubeArray: {},
  textureGather: {},
  f16: { directive: 'f16', hostFeature: 'shader-f16' },
  subgroups: { directive: 'subgroups', hostFeature: 'subgroups' },
  clipDistances: { directive: 'clip_distances', hostFeature: 'clip-distances' },
  primitiveIndex: { directive: 'primitive_index', hostFeature: 'primitive-index' },
  dualSourceBlending: { directive: 'dual_source_blending', hostFeature: 'dual-source-blending' },
  floatRenderTarget: {}, // core in WebGPU: an rgba32float render target needs no feature
  float32Blend: { hostFeature: 'float32-blendable' },
  float32Filterable: { hostFeature: 'float32-filterable' },
} satisfies CapProfile;

export const WGSL_ABSENT_BUILTINS: ReadonlyMap<string, string> = new Map([
  [
    'point_size',
    'does not exist in WGSL — WebGPU point-list primitives are always 1px. Expand an instanced quad in the vertex stage instead (see map/src/shaders/dsl/point.ts).',
  ],
  [
    'point_coord',
    'does not exist in WGSL — there is no point-sprite coordinate. Interpolate a @location(n) corner uv from the expanded quad instead (see map/src/shaders/dsl/point.ts).',
  ],
  [
    'frag_coord',
    'does not exist in WGSL — the fragment-stage framebuffer coordinate (GLSL gl_FragCoord) is @builtin(position) on a fragment entry parameter.',
  ],
]);
