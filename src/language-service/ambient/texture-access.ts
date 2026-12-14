import { docOf } from '../docs/doc-of.js';
import { FUNCTION_DOCS } from '../docs.js';
import { renderJSDoc } from './type-docs.js';

export const TEXTURE_ACCESS_DTS = `${renderJSDoc(docOf(FUNCTION_DOCS, 'textureLoad'))}
declare function textureLoad<E extends TextureElem = f32>(
  tex: texture_2d<E>,
  coord: TexelCoord2,
  level: number,
): Vec4OfElem<E>
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureLoad'))}
declare function textureLoad<E extends TextureElem = f32>(
  tex: texture_2d_array<E>,
  coord: TexelCoord2,
  layer: number,
  level: number,
): Vec4OfElem<E>
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureLoad'))}
declare function textureLoad<E extends TextureElem = f32>(
  tex: texture_3d<E>,
  coord: TexelCoord3,
  level: number,
): Vec4OfElem<E>
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureLoad'))}
declare function textureLoad<E extends TextureElem = f32>(
  tex: texture_1d<E>,
  coord: number,
  level: number,
): Vec4OfElem<E>
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureLoad'))}
declare function textureLoad<E extends TextureElem = f32>(
  tex: texture_multisampled_2d<E>,
  coord: TexelCoord2,
  sampleIndex: number,
): Vec4OfElem<E>
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureLoad'))}
declare function textureLoad(tex: texture_depth_multisampled_2d, coord: TexelCoord2, sampleIndex: number): f32
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureLoad'))}
declare function textureLoad<F extends StorageFormat, A extends 'read' | 'read_write'>(
  tex: texture_storage_2d<F, A>,
  coord: TexelCoord2,
): StorageTexel<F>
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureLoad'))}
declare function textureLoad<F extends StorageFormat, A extends 'read' | 'read_write'>(
  tex: texture_storage_2d_array<F, A>,
  coord: TexelCoord2,
  layer: number,
): StorageTexel<F>
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureStore'))}
declare function textureStore<F extends StorageFormat, A extends 'write' | 'read_write'>(
  tex: texture_storage_2d<F, A>,
  coord: TexelCoord2,
  value: StorageTexel<F>,
): void
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureStore'))}
declare function textureStore<F extends StorageFormat, A extends 'write' | 'read_write'>(
  tex: texture_storage_2d_array<F, A>,
  coord: TexelCoord2,
  layer: number,
  value: StorageTexel<F>,
): void
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureDimensions'))}
declare function textureDimensions<E extends TextureElem = f32>(
  tex: texture_2d<E> | texture_2d_array<E>,
  level?: number,
): vec2u
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureDimensions'))}
declare function textureDimensions<E extends TextureElem = f32>(
  tex: texture_cube<E> | texture_cube_array<E>,
  level?: number,
): vec2u
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureDimensions'))}
declare function textureDimensions<E extends TextureElem = f32>(
  tex: texture_3d<E>,
  level?: number,
): vec3u
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureDimensions'))}
declare function textureDimensions<E extends TextureElem = f32>(tex: texture_1d<E>, level?: number): u32
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureDimensions'))}
declare function textureDimensions<E extends TextureElem = f32>(tex: texture_multisampled_2d<E>): vec2u
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureNumSamples'))}
declare function textureNumSamples<E extends TextureElem = f32>(
  tex: texture_multisampled_2d<E> | texture_depth_multisampled_2d,
): u32
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureDimensions'))}
declare function textureDimensions(
  tex:
    | texture_depth_2d
    | texture_depth_2d_array
    | texture_depth_cube
    | texture_depth_cube_array
    | texture_depth_multisampled_2d,
  level?: number,
): vec2u
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureNumLayers'))}
declare function textureNumLayers<E extends TextureElem = f32>(tex: texture_cube_array<E>): u32
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureNumLayers'))}
declare function textureNumLayers(tex: texture_depth_cube_array): u32
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureNumLayers'))}
declare function textureNumLayers(tex: texture_depth_2d_array): u32
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureDimensions'))}
declare function textureDimensions<F extends StorageFormat, A extends StorageAccess>(
  tex: texture_storage_2d<F, A> | texture_storage_2d_array<F, A>,
): vec2u
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureNumLayers'))}
declare function textureNumLayers<E extends TextureElem = f32>(tex: texture_2d_array<E>): u32
${renderJSDoc(docOf(FUNCTION_DOCS, 'textureNumLayers'))}
declare function textureNumLayers<F extends StorageFormat, A extends StorageAccess>(
  tex: texture_storage_2d_array<F, A>,
): u32
`;
