import { docOf } from '../docs/doc-of.js';
import { FUNCTION_DOCS } from '../docs.js';
import { renderJSDoc } from './type-docs.js';

export const TEXTURE_SAMPLING_DTS = `${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleCompare'))}
declare function textureSampleCompare(
  tex: texture_depth_2d,
  smp: sampler_comparison,
  uv: vec2,
  ref: number,
): f32
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleCompare'))}
declare function textureSampleCompare(
  tex: texture_depth_2d_array,
  smp: sampler_comparison,
  uv: vec2,
  layer: number,
  ref: number,
): f32
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleCompareLevel'))}
declare function textureSampleCompareLevel(
  tex: texture_depth_2d,
  smp: sampler_comparison,
  uv: vec2,
  ref: number,
): f32
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleCompareLevel'))}
declare function textureSampleCompareLevel(
  tex: texture_depth_2d_array,
  smp: sampler_comparison,
  uv: vec2,
  layer: number,
  ref: number,
): f32
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleCompare'))}
declare function textureSampleCompare(
  tex: texture_depth_cube,
  smp: sampler_comparison,
  dir: vec3,
  ref: number,
): f32
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleCompareLevel'))}
declare function textureSampleCompareLevel(
  tex: texture_depth_cube,
  smp: sampler_comparison,
  dir: vec3,
  ref: number,
): f32
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleCompare'))}
declare function textureSampleCompare(
  tex: texture_depth_cube_array,
  smp: sampler_comparison,
  dir: vec3,
  layer: number,
  ref: number,
): f32
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleCompareLevel'))}
declare function textureSampleCompareLevel(
  tex: texture_depth_cube_array,
  smp: sampler_comparison,
  dir: vec3,
  layer: number,
  ref: number,
): f32
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureGather'))}
declare function textureGather<E extends TextureElem = f32>(
  component: number,
  tex: texture_2d<E>,
  smp: sampler,
  uv: vec2,
): Vec4OfElem<E>
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureGather'))}
declare function textureGather<E extends TextureElem = f32>(
  component: number,
  tex: texture_2d_array<E>,
  smp: sampler,
  uv: vec2,
  layer: number,
): Vec4OfElem<E>
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureGather'))}
declare function textureGather<E extends TextureElem = f32>(
  component: number,
  tex: texture_cube<E>,
  smp: sampler,
  dir: vec3,
): Vec4OfElem<E>
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureGather'))}
declare function textureGather<E extends TextureElem = f32>(
  component: number,
  tex: texture_cube_array<E>,
  smp: sampler,
  dir: vec3,
  layer: number,
): Vec4OfElem<E>
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureGather'))}
declare function textureGather(tex: texture_depth_2d, smp: sampler, uv: vec2): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureGather'))}
declare function textureGather(tex: texture_depth_2d_array, smp: sampler, uv: vec2, layer: number): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureGather'))}
declare function textureGather(tex: texture_depth_cube, smp: sampler, dir: vec3): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureGather'))}
declare function textureGather(tex: texture_depth_cube_array, smp: sampler, dir: vec3, layer: number): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureGatherCompare'))}
declare function textureGatherCompare(
  tex: texture_depth_2d,
  smp: sampler_comparison,
  uv: vec2,
  ref: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureGatherCompare'))}
declare function textureGatherCompare(
  tex: texture_depth_2d_array,
  smp: sampler_comparison,
  uv: vec2,
  layer: number,
  ref: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureGatherCompare'))}
declare function textureGatherCompare(
  tex: texture_depth_cube,
  smp: sampler_comparison,
  dir: vec3,
  ref: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureGatherCompare'))}
declare function textureGatherCompare(
  tex: texture_depth_cube_array,
  smp: sampler_comparison,
  dir: vec3,
  layer: number,
  ref: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSample'))}
declare function textureSample(tex: texture_2d<f32>, smp: sampler, uv: vec2): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSample'))}
declare function textureSample(
  tex: texture_2d_array<f32>,
  smp: sampler,
  uv: vec2,
  layer: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSample'))}
declare function textureSample(tex: texture_cube<f32>, smp: sampler, dir: vec3): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSample'))}
declare function textureSample(tex: texture_3d<f32>, smp: sampler, coord: vec3): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSample'))}
declare function textureSample(tex: texture_1d<f32>, smp: sampler, coord: number): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSample'))}
declare function textureSample(
  tex: texture_cube_array<f32>,
  smp: sampler,
  dir: vec3,
  layer: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleLevel'))}
declare function textureSampleLevel(
  tex: texture_2d<f32>,
  smp: sampler,
  uv: vec2,
  level: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleLevel'))}
declare function textureSampleLevel(
  tex: texture_2d_array<f32>,
  smp: sampler,
  uv: vec2,
  layer: number,
  level: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleLevel'))}
declare function textureSampleLevel(
  tex: texture_cube<f32>,
  smp: sampler,
  dir: vec3,
  level: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleLevel'))}
declare function textureSampleLevel(
  tex: texture_3d<f32>,
  smp: sampler,
  coord: vec3,
  level: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleLevel'))}
declare function textureSampleLevel(tex: texture_1d<f32>, smp: sampler, coord: number, level: number): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleLevel'))}
declare function textureSampleLevel(
  tex: texture_cube_array<f32>,
  smp: sampler,
  dir: vec3,
  layer: number,
  level: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleBias'))}
declare function textureSampleBias(tex: texture_2d<f32>, smp: sampler, uv: vec2, bias: number): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleBias'))}
declare function textureSampleBias(
  tex: texture_2d_array<f32>,
  smp: sampler,
  uv: vec2,
  layer: number,
  bias: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleBias'))}
declare function textureSampleBias(
  tex: texture_cube<f32>,
  smp: sampler,
  dir: vec3,
  bias: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleBias'))}
declare function textureSampleBias(
  tex: texture_3d<f32>,
  smp: sampler,
  coord: vec3,
  bias: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleBias'))}
declare function textureSampleBias(
  tex: texture_cube_array<f32>,
  smp: sampler,
  dir: vec3,
  layer: number,
  bias: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleGrad'))}
declare function textureSampleGrad(
  tex: texture_2d<f32>,
  smp: sampler,
  uv: vec2,
  ddx: vec2,
  ddy: vec2,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleGrad'))}
declare function textureSampleGrad(
  tex: texture_2d_array<f32>,
  smp: sampler,
  uv: vec2,
  layer: number,
  ddx: vec2,
  ddy: vec2,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleGrad'))}
declare function textureSampleGrad(
  tex: texture_cube<f32>,
  smp: sampler,
  dir: vec3,
  ddx: vec3,
  ddy: vec3,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleGrad'))}
declare function textureSampleGrad(
  tex: texture_3d<f32>,
  smp: sampler,
  coord: vec3,
  ddx: vec3,
  ddy: vec3,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleGrad'))}
declare function textureSampleGrad(
  tex: texture_cube_array<f32>,
  smp: sampler,
  dir: vec3,
  layer: number,
  ddx: vec3,
  ddy: vec3,
): vec4
`;
