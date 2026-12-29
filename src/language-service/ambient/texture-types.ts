export const TEXTURE_TYPES_DTS = `declare const textureTag: unique symbol
declare const samplerTag: unique symbol
/** The texture and sampler HANDLES. Opaque tags, not identities: a texture is not a value
 * you can do arithmetic on, and the only things that accept one are the texture reads below,
 * which is exactly what the compiler enforces. \`E\` is the sampled element kind and
 * \`A\` whether the view is an array, so \`textureNumLayers\` can refuse a plain 2D texture in
 * the editor the way the compiler refuses it. */
/** What a sampled texture's element may be: "T must be f32, i32, or u32" (wgsl.txt:7047-7048).
 * It was unconstrained, so \`texture_2d<bool>\` typechecked in the editor while the compiler
 * refused it. */
type TextureElem = f32 | i32 | u32
/** The \`vec4\` a texel fetch yields, by the texture's element: WGSL's \`textureLoad\` returns
 * \`vec4<T>\` (wgsl.txt:24137-24176), and every overload used to say \`vec4\`, so a fetch from a
 * \`texture_2d<u32>\` read as an f32 vector in the editor. Keyed on \`keyof\` for the reason
 * \`VecElemOf\` is: the scalar brands are optional properties and so are mutually assignable. */
type Vec4OfElem<E> = typeof u32Tag extends keyof E
  ? vec4u
  : typeof i32Tag extends keyof E
    ? vec4i
    : vec4
/** A texel coordinate: WGSL takes "i32, or u32" (wgsl.txt:24129) and the ambient overloads took
 * the signed one alone, so \`textureLoad(t, vec2u(...), 0)\` — which Tint accepts, measured —
 * was red in the editor and green in the compiler. NOT called \`IVecN\`: that reads like GLSL's
 * \`ivec2\`, which is not a name this surface has, and the union is both signednesses. */
type TexelCoord2 = vec2i | vec2u
type TexelCoord3 = vec3i | vec3u
type texture_2d<E extends TextureElem = f32> = { readonly [textureTag]: readonly [E, false] }
type texture_2d_array<E extends TextureElem = f32> = { readonly [textureTag]: readonly [E, true] }
/** A cube texture is six faces looked up by a DIRECTION, and a 3D texture a volume addressed
 * by a \`vec3\` coordinate. A cube's element is not \`f32\` alone: \`textureGather\` reads an
 * integer cube, so the element is the same \`TextureElem\` every sampled texture takes, and it
 * is SAMPLING that is float-only — which the compiler says at the call rather than at the
 * declaration. */
type texture_cube<E extends TextureElem = f32> = { readonly [textureTag]: readonly [E, 'cube'] }
type texture_3d<E extends TextureElem = f32> = { readonly [textureTag]: readonly [E, '3d'] }
/** Roadmap 0.4 item 12: a 1D texture is a row of texels addressed by ONE number, and a cube
 * array is N cube maps addressed by a direction and a layer. TypeShade emits no GLSL ES 3.00
 * form of either yet, so a module using one emits WGSL alone: not supported yet on WebGL2. */
type texture_1d<E extends TextureElem = f32> = { readonly [textureTag]: readonly [E, '1d'] }
type texture_cube_array<E extends TextureElem = f32> = {
  readonly [textureTag]: readonly [E, 'cube-array']
}
/** A multisampled colour texture (roadmap 0.4 item 13): read one sample at a time with
 * \`textureLoad(t, coords, sampleIndex)\`, never sampled. Not supported yet on the WebGL2 tier. */
type texture_multisampled_2d<E extends TextureElem = f32> = {
  readonly [textureTag]: readonly [E, '2d-ms']
}
type sampler = { readonly [samplerTag]: true }

declare const storageTextureTag: unique symbol
/** The texel formats a storage texture may carry: the sixteen every WebGPU device stores to
 * with no feature requested, plus \`"bgra8unorm"\`, which needs the \`bgra8unorm-storage\`
 * feature and stores only. Measured against a real device, not read off a spec — a format
 * outside them compiles and then fails when the host builds the bind group. */
type StorageFormat =
  | 'rgba8unorm'
  | 'rgba8snorm'
  | 'rgba8uint'
  | 'rgba8sint'
  | 'rgba16uint'
  | 'rgba16sint'
  | 'rgba16float'
  | 'r32uint'
  | 'r32sint'
  | 'r32float'
  | 'rg32uint'
  | 'rg32sint'
  | 'rg32float'
  | 'rgba32uint'
  | 'rgba32sint'
  | 'rgba32float'
  | 'bgra8unorm'
/** How a shader may touch a storage texture. \`"read_write"\` is the three single-channel
 * 32-bit formats only, which {@link texture_storage_2d} enforces. */
type StorageAccess = 'write' | 'read' | 'read_write'
/** The formats a device stores AND loads through one binding. Every other format is
 * \`"write"\` or \`"read"\`, one at a time. */
type ReadWriteStorageFormat = 'r32uint' | 'r32sint' | 'r32float'
/** The formats a device stores to and never loads from, which is \`"bgra8unorm"\` alone.
 * Measured: a bind group layout for it at \`read-only\` or \`read-write\` is refused with
 * "does not support storage texture access", on a device that requested the feature. */
type WriteOnlyStorageFormat = 'bgra8unorm'
/** The texel a format's channel kind decides: a \`"…uint"\` format is a \`vec4u\`, a
 * \`"…sint"\` one a \`vec4i\`, and every other one — unorm, snorm and float — a \`vec4\`.
 * Written as a conditional type so the editor refuses a mismatched store the way the compiler
 * does, rather than leaving it to the compile step. */
type StorageTexel<F extends StorageFormat> = F extends \`\${string}uint\`
  ? vec4u
  : F extends \`\${string}sint\`
    ? vec4i
    : vec4
/** A storage texture HANDLE: an image read and written by texel coordinate, with no sampler
 * and no filtering. The format and the access mode are part of its TYPE, as they are in WGSL,
 * so a binding says what it is and every call against it is checked against that. An access
 * mode of \`"read_write"\` is admitted only for the formats a device allows it for. */
type texture_storage_2d<
  F extends StorageFormat,
  A extends StorageAccess = 'write',
> = A extends 'write'
  ? { readonly [storageTextureTag]: readonly [F, A, false] }
  : F extends WriteOnlyStorageFormat
    ? never
    : A extends 'read_write'
      ? F extends ReadWriteStorageFormat
        ? { readonly [storageTextureTag]: readonly [F, A, false] }
        : never
      : { readonly [storageTextureTag]: readonly [F, A, false] }
type texture_storage_2d_array<
  F extends StorageFormat,
  A extends StorageAccess = 'write',
> = A extends 'write'
  ? { readonly [storageTextureTag]: readonly [F, A, true] }
  : F extends WriteOnlyStorageFormat
    ? never
    : A extends 'read_write'
      ? F extends ReadWriteStorageFormat
        ? { readonly [storageTextureTag]: readonly [F, A, true] }
        : never
      : { readonly [storageTextureTag]: readonly [F, A, true] }
/** A 3D storage texture: a volume read and written by a \`vec3\` texel coordinate. It takes the
 * formats and the access modes of {@link texture_storage_2d}, and it has no layers. */
type texture_storage_3d<
  F extends StorageFormat,
  A extends StorageAccess = 'write',
> = A extends 'write'
  ? { readonly [storageTextureTag]: readonly [F, A, '3d'] }
  : F extends WriteOnlyStorageFormat
    ? never
    : A extends 'read_write'
      ? F extends ReadWriteStorageFormat
        ? { readonly [storageTextureTag]: readonly [F, A, '3d'] }
        : never
      : { readonly [storageTextureTag]: readonly [F, A, '3d'] }

declare const depthTextureTag: unique symbol
declare const samplerComparisonTag: unique symbol
/** A depth texture, the texture a shadow map is: single-channel float with no element type of
 * its own, read by COMPARISON through a \`sampler_comparison\`. \`A\` is whether the view is
 * an array. A plain read of one is not admitted yet, so no \`textureSample\` or
 * \`textureLoad\` overload takes it. */
type texture_depth_2d = { readonly [depthTextureTag]: false }
type texture_depth_2d_array = { readonly [depthTextureTag]: true }
/** The shadow map of a point light, compared by the direction from the light. */
type texture_depth_cube = { readonly [depthTextureTag]: 'cube' }
/** The shadow maps of N point lights in one binding; not supported yet on the WebGL2 tier, like \`texture_cube_array\`. */
type texture_depth_cube_array = { readonly [depthTextureTag]: 'cube-array' }
/** The depth attachment of an MSAA target, read one sample at a time and never compared. */
type texture_depth_multisampled_2d = { readonly [depthTextureTag]: '2d-ms' }
/** The sampler a depth comparison takes. Not interchangeable with \`sampler\` in either
 * direction, which the overloads below make the editor say before the compiler does. */
type sampler_comparison = { readonly [samplerComparisonTag]: true }

`;
