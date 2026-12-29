import type { TextureTexts } from '../../form-types/subgroup-texture.js';

const SIZE_2D = 'The width and height in texels, a `vec2u`.';

const atLevel = (size: string): string =>
  `${size} It is the size of the mip level \`level\`, or of level 0 when \`level\` is left out.`;

export const TEXTURE_TEXTS: TextureTexts = {
  sampledElement: 'The sampled element type of `texture`: `f32`, `i32` or `u32`.',
  texelFormat: 'The texel format of `texture`, such as `"rgba8unorm"` or `"r32uint"`.',
  loadAccess: 'The access mode of `texture`: `"read"` or `"read_write"`.',
  storeAccess: 'The access mode of `texture`: `"write"` or `"read_write"`.',
  anyAccess: 'The access mode of `texture`: `"read"`, `"write"` or `"read_write"`.',
  sampled2d: 'The 2D float texture to sample.',
  sampled2dArray: 'The 2D array float texture to sample.',
  sampledCube: 'The cube float texture to sample.',
  sampledCubeArray: 'The cube array float texture to sample.',
  sampled3d: 'The 3D float texture to sample.',
  sampled1d: 'The 1D float texture to sample.',
  depth2d: 'The 2D depth texture to read.',
  depth2dArray: 'The 2D array depth texture to read.',
  depthCube: 'The cube depth texture to read.',
  depthCubeArray: 'The cube array depth texture to read.',
  sampler: 'The sampler that sets the filtering and the address mode.',
  comparisonSampler: 'The comparison sampler that sets the filtering and the compare function.',
  coords2d:
    'The normalized texture coordinate, a `vec2`. 0 to 1 spans the texture. The address mode of the sampler handles values outside that range.',
  coords3d:
    'The normalized texture coordinate, a `vec3`. 0 to 1 spans the texture. The address mode of the sampler handles values outside that range.',
  coordsCube: 'The direction from the center of the cube, a `vec3`. It need not be normalized.',
  coords1d:
    'The normalized texture coordinate, an `f32`. 0 to 1 spans the texture. The address mode of the sampler handles values outside that range.',
  layer: 'The zero-based layer to read, a whole number.',
  depthReference: 'The reference depth, an `f32`, that each texel depth is compared with.',
  sampleLevel:
    'The mip level to sample, an `f32`. With a linear mipmap filter, a fraction blends two levels.',
  texel2d: 'The texel position, a `vec2i` or `vec2u`, zero-based, counted in whole texels.',
  texel3d: 'The texel position, a `vec3i` or `vec3u`, zero-based, counted in whole texels.',
  texel1d: 'The texel position, an `i32` or `u32`, zero-based, counted in whole texels.',
  loadLevel: 'The mip level to read, an `i32` or `u32`. Level 0 is the largest.',
  sampleIndex: 'The index of the sample to read, an `i32` or `u32`.',
  dimensionsLevel:
    'The mip level to measure, an `i32` or `u32`. It defaults to 0, the largest level.',
  filteredColor: 'The filtered texel as a `vec4`: red, green, blue and alpha.',
  bias: 'The offset added to the implicit level of detail, an `f32`.',
  comparedImplicit:
    'An `f32` in 0 to 1: the share of compared texels that passed the depth test. The level comes from the screen derivatives.',
  comparedLevelZero:
    'An `f32` in 0 to 1: the share of compared texels that passed the depth test. The call reads mip level 0.',
  gatheredComparisons:
    'A `vec4` of the four comparison results, each 0 or 1, in the order of the four texels `textureGather` reads.',
  gatheredDepths:
    'A `vec4` of the four depth values that `textureGather` reads, one for each texel.',
  channel:
    'The channel to read: 0 for red, 1 for green, 2 for blue, 3 for alpha. Write it as a constant in the call.',
  channelResult:
    'The chosen channel of the four texels, a `vec4`, `vec4i` or `vec4u` by the element type `E`.',
  gather2d: 'The 2D texture to read. Its element type picks the result type.',
  gather2dArray: 'The 2D array texture to read. Its element type picks the result type.',
  gatherCube: 'The cube texture to read. Its element type picks the result type.',
  gatherCubeArray: 'The cube array texture to read. Its element type picks the result type.',
  loadedTexel: 'The texel at `coords` as a `vec4`, `vec4i` or `vec4u`, by the element type `E`.',
  storageTexel:
    'The texel at `coords`. Its type follows the format `F`: `vec4u` for a `"…uint"` format, `vec4i` for a `"…sint"` format, else `vec4`.',
  load2d: 'The 2D texture to read. Its element type picks the result type.',
  load2dArray: 'The 2D array texture to read. Its element type picks the result type.',
  load3d: 'The 3D texture to read. Its element type picks the result type.',
  load1d: 'The 1D texture to read. Its element type picks the result type.',
  loadMultisampled: 'The multisampled 2D texture to read. Its element type picks the result type.',
  storageRead:
    'The storage texture to read. It is bound with the access mode `"read"` or `"read_write"`.',
  storageWrite:
    'The storage texture to write. It is bound with the access mode `"write"` or `"read_write"`.',
  storedValue:
    'The texel to store. Its type follows the format `F`: `vec4u` for a `"…uint"` format, `vec4i` for a `"…sint"` format, else `vec4`.',
  loadDepthMultisampled: 'The multisampled 2D depth texture to read.',
  depthSample: 'The depth of the sample at `coords`, an `f32`.',
  storageArrayRead:
    'The 2D array storage texture to read. It is bound with the access mode `"read"` or `"read_write"`.',
  storageArrayWrite:
    'The 2D array storage texture to write. It is bound with the access mode `"write"` or `"read_write"`.',
  measured2d: 'The 2D or 2D array texture to measure.',
  measuredCube: 'The cube or cube array texture to measure.',
  measured3d: 'The 3D texture to measure.',
  measured1d: 'The 1D texture to measure.',
  measuredMultisampled: 'The multisampled 2D texture to measure.',
  measuredDepth: 'The depth texture to measure.',
  measuredDepthMultisampled: 'The multisampled depth texture to measure.',
  measuredStorage: 'The 2D or 2D array storage texture to measure.',
  measuredStorage3d: 'The 3D storage texture to measure.',
  queriedMultisampled: 'The multisampled texture to query.',
  sampleCount: 'The count of samples in each texel, a `u32`.',
  queriedCubeArray: 'The cube array texture to query.',
  queriedDepthCubeArray: 'The cube array depth texture to query.',
  queriedDepth2dArray: 'The 2D array depth texture to query.',
  queried2dArray: 'The 2D array texture to query.',
  queriedStorageArray: 'The 2D array storage texture to query.',
  size2d: SIZE_2D,
  size3d: 'The width, height and depth in texels, a `vec3u`.',
  size2dAtLevel: atLevel(SIZE_2D),
  faceSizeAtLevel: atLevel('The width and height of one face in texels, a `vec2u`.'),
  size3dAtLevel: atLevel('The width, height and depth in texels, a `vec3u`.'),
  width1dAtLevel: atLevel('The width in texels, a `u32`.'),
  depthSizeAtLevel: atLevel(
    'The width and height in texels, a `vec2u`. On a cube texture it is the size of one face.',
  ),
  layerCount: 'The count of layers, a `u32`.',
  gradientX: (type) =>
    `The gradient of \`coords\` along screen x, a \`${type}\`. With \`ddy\`, it sets the level of detail.`,
  gradientY: (type) =>
    `The gradient of \`coords\` along screen y, a \`${type}\`. With \`ddx\`, it sets the level of detail.`,
};
