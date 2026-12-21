import { docOf } from '../docs/doc-of.js';
import { FUNCTION_DOCS } from '../docs.js';
import { renderJSDoc } from './type-docs.js';

export const TEXTURE_SAMPLING_DTS = `${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleCompare'))}
declare function textureSampleCompare(
  texture: texture_depth_2d,
  sampler: sampler_comparison,
  coords: vec2,
  depth_ref: number,
): f32
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleCompare'))}
declare function textureSampleCompare(
  texture: texture_depth_2d_array,
  sampler: sampler_comparison,
  coords: vec2,
  array_index: number,
  depth_ref: number,
): f32
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleCompareLevel'))}
declare function textureSampleCompareLevel(
  texture: texture_depth_2d,
  sampler: sampler_comparison,
  coords: vec2,
  depth_ref: number,
): f32
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleCompareLevel'))}
declare function textureSampleCompareLevel(
  texture: texture_depth_2d_array,
  sampler: sampler_comparison,
  coords: vec2,
  array_index: number,
  depth_ref: number,
): f32
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleCompare'))}
declare function textureSampleCompare(
  texture: texture_depth_cube,
  sampler: sampler_comparison,
  coords: vec3,
  depth_ref: number,
): f32
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleCompareLevel'))}
declare function textureSampleCompareLevel(
  texture: texture_depth_cube,
  sampler: sampler_comparison,
  coords: vec3,
  depth_ref: number,
): f32
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleCompare'))}
declare function textureSampleCompare(
  texture: texture_depth_cube_array,
  sampler: sampler_comparison,
  coords: vec3,
  array_index: number,
  depth_ref: number,
): f32
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleCompareLevel'))}
declare function textureSampleCompareLevel(
  texture: texture_depth_cube_array,
  sampler: sampler_comparison,
  coords: vec3,
  array_index: number,
  depth_ref: number,
): f32
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureGather'))}
declare function textureGather<E extends TextureElem = f32>(
  component: number,
  texture: texture_2d<E>,
  sampler: sampler,
  coords: vec2,
): Vec4OfElem<E>
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureGather'))}
declare function textureGather<E extends TextureElem = f32>(
  component: number,
  texture: texture_2d_array<E>,
  sampler: sampler,
  coords: vec2,
  array_index: number,
): Vec4OfElem<E>
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureGather'))}
declare function textureGather<E extends TextureElem = f32>(
  component: number,
  texture: texture_cube<E>,
  sampler: sampler,
  coords: vec3,
): Vec4OfElem<E>
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureGather'))}
declare function textureGather<E extends TextureElem = f32>(
  component: number,
  texture: texture_cube_array<E>,
  sampler: sampler,
  coords: vec3,
  array_index: number,
): Vec4OfElem<E>
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureGather'))}
declare function textureGather(texture: texture_depth_2d, sampler: sampler, coords: vec2): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureGather'))}
declare function textureGather(texture: texture_depth_2d_array, sampler: sampler, coords: vec2, array_index: number): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureGather'))}
declare function textureGather(texture: texture_depth_cube, sampler: sampler, coords: vec3): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureGather'))}
declare function textureGather(texture: texture_depth_cube_array, sampler: sampler, coords: vec3, array_index: number): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureGatherCompare'))}
declare function textureGatherCompare(
  texture: texture_depth_2d,
  sampler: sampler_comparison,
  coords: vec2,
  depth_ref: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureGatherCompare'))}
declare function textureGatherCompare(
  texture: texture_depth_2d_array,
  sampler: sampler_comparison,
  coords: vec2,
  array_index: number,
  depth_ref: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureGatherCompare'))}
declare function textureGatherCompare(
  texture: texture_depth_cube,
  sampler: sampler_comparison,
  coords: vec3,
  depth_ref: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureGatherCompare'))}
declare function textureGatherCompare(
  texture: texture_depth_cube_array,
  sampler: sampler_comparison,
  coords: vec3,
  array_index: number,
  depth_ref: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSample'))}
declare function textureSample(texture: texture_2d<f32>, sampler: sampler, coords: vec2): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSample'))}
declare function textureSample(
  texture: texture_2d_array<f32>,
  sampler: sampler,
  coords: vec2,
  array_index: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSample'))}
declare function textureSample(texture: texture_cube<f32>, sampler: sampler, coords: vec3): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSample'))}
declare function textureSample(texture: texture_3d<f32>, sampler: sampler, coords: vec3): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSample'))}
declare function textureSample(texture: texture_1d<f32>, sampler: sampler, coords: number): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSample'))}
declare function textureSample(
  texture: texture_cube_array<f32>,
  sampler: sampler,
  coords: vec3,
  array_index: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleLevel'))}
declare function textureSampleLevel(
  texture: texture_2d<f32>,
  sampler: sampler,
  coords: vec2,
  level: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleLevel'))}
declare function textureSampleLevel(
  texture: texture_2d_array<f32>,
  sampler: sampler,
  coords: vec2,
  array_index: number,
  level: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleLevel'))}
declare function textureSampleLevel(
  texture: texture_cube<f32>,
  sampler: sampler,
  coords: vec3,
  level: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleLevel'))}
declare function textureSampleLevel(
  texture: texture_3d<f32>,
  sampler: sampler,
  coords: vec3,
  level: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleLevel'))}
declare function textureSampleLevel(texture: texture_1d<f32>, sampler: sampler, coords: number, level: number): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleLevel'))}
declare function textureSampleLevel(
  texture: texture_cube_array<f32>,
  sampler: sampler,
  coords: vec3,
  array_index: number,
  level: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleBias'))}
declare function textureSampleBias(texture: texture_2d<f32>, sampler: sampler, coords: vec2, bias: number): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleBias'))}
declare function textureSampleBias(
  texture: texture_2d_array<f32>,
  sampler: sampler,
  coords: vec2,
  array_index: number,
  bias: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleBias'))}
declare function textureSampleBias(
  texture: texture_cube<f32>,
  sampler: sampler,
  coords: vec3,
  bias: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleBias'))}
declare function textureSampleBias(
  texture: texture_3d<f32>,
  sampler: sampler,
  coords: vec3,
  bias: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleBias'))}
declare function textureSampleBias(
  texture: texture_cube_array<f32>,
  sampler: sampler,
  coords: vec3,
  array_index: number,
  bias: number,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleGrad'))}
declare function textureSampleGrad(
  texture: texture_2d<f32>,
  sampler: sampler,
  coords: vec2,
  ddx: vec2,
  ddy: vec2,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleGrad'))}
declare function textureSampleGrad(
  texture: texture_2d_array<f32>,
  sampler: sampler,
  coords: vec2,
  array_index: number,
  ddx: vec2,
  ddy: vec2,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleGrad'))}
declare function textureSampleGrad(
  texture: texture_cube<f32>,
  sampler: sampler,
  coords: vec3,
  ddx: vec3,
  ddy: vec3,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleGrad'))}
declare function textureSampleGrad(
  texture: texture_3d<f32>,
  sampler: sampler,
  coords: vec3,
  ddx: vec3,
  ddy: vec3,
): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureSampleGrad'))}
declare function textureSampleGrad(
  texture: texture_cube_array<f32>,
  sampler: sampler,
  coords: vec3,
  array_index: number,
  ddx: vec3,
  ddy: vec3,
): vec4
`;
