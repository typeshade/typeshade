import { andGap, gap, na, raw, refused, type Row, typed } from '../model.js';

export const TEXTURE_DESCRIPTOR_ROWS: readonly Row[] = [
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUTextureBindingLayout.sampleType`',
    covers: ['GPUTextureBindingLayout.sampleType'],
    evidence: 'src/runtime/program.ts#layoutEntry~"const sampleType ="',
    webgpu: typed(
      'src/runtime/runtime.test.ts',
      'sampleType, viewDimension, multisampled from the manifest',
    ),
    webgl2: na(
      'WebGL2 has no bind group layout; its bindings are set by name. The binding kind itself is typed: see GPUTextureSampleType.',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUTextureBindingLayout.viewDimension`',
    covers: ['GPUTextureBindingLayout.viewDimension'],
    evidence: 'src/runtime/program.ts#layoutEntry~"viewDimension: r.textureDim"',
    webgpu: typed(
      'src/runtime/runtime.test.ts',
      'sampleType, viewDimension, multisampled from the manifest',
    ),
    webgl2: na(
      'WebGL2 has no bind group layout; its bindings are set by name. The binding kind itself is typed: see GPUTextureViewDimension.',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUTextureBindingLayout.multisampled`',
    covers: ['GPUTextureBindingLayout.multisampled'],
    evidence: 'src/runtime/program.ts#layoutEntry~"multisampled: r.textureDim"',
    webgpu: typed(
      'src/runtime/runtime.test.ts',
      'sampleType, viewDimension, multisampled from the manifest',
    ),
    webgl2: na('WebGL2 has no bind group layout; its bindings are set by name'),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUTextureDescriptor.size`',
    covers: ['GPUTextureDescriptor.size'],
    evidence:
      'src/runtime/resources.ts#TextureOptions.size|TextureImpl~"size: [width, height, o.size[2] ?? 1]"; src/rhi/webgpu/texture-ops.ts#createTexture~"size: desc.size"; src/runtime/gl-draw/texture.ts#GlTextureImpl.constructor; src/rhi/webgl2/texture-ops.ts#createGlTexture~"texStorage2D"',
    webgpu: typed(
      'src/runtime/runtime.test.ts',
      'size, format, dimension (2d, 3d), sampleCount and storage usage',
    ),
    webgl2: typed(
      'scripts/compile-gate.ts',
      'also: array layers and a 3D depth are refused (Rule 11.11, `GlTextureImpl` constructor of `src/runtime/gl-draw/texture.ts`); typed for size [width, height]',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUTextureDescriptor.mipLevelCount`',
    covers: ['GPUTextureDescriptor.mipLevelCount'],
    evidence:
      'src/runtime/resources.ts#TextureOptions.mipLevelCount|TextureImpl; src/runtime/texture-mips.ts#mipLevelCountOf; src/runtime/gl-draw/texture.ts#GlTextureImpl',
    webgpu: typed(
      'scripts/user-journey.ts',
      'device.texture({ mipLevelCount }) makes the levels, and a count past the full chain is refused (change 0177 M2, src/runtime/texture-mips.test.ts); journeys/mip-chain',
    ),
    webgl2: typed(
      'scripts/user-journey.ts',
      'device.texture({ mipLevelCount }) makes the levels with texStorage2D (change 0177 M1 and M2, src/runtime/texture-mips.test.ts); journeys/mip-chain',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUTextureDescriptor.sampleCount`',
    covers: ['GPUTextureDescriptor.sampleCount'],
    evidence:
      'src/runtime/resources.ts#TextureOptions.sampleCount|TextureImpl~"sampleCount: samples"; src/runtime/gl-draw/texture.ts#GlTextureImpl.constructor',
    webgpu: gap(
      15,
      'typed in code; no test reads it on this target (Rule 11.18): the only rt.texture call with a sampleCount is the WebGL2 refusal (src/runtime/runtime.test.ts:1884); roadmap 13 names the multisampled load (docs/roadmap.md:226); size, format, dimension (2d, 3d), sampleCount and storage usage',
      645,
    ),
    webgl2: refused(
      'Rule 11.11',
      'omit sampleCount (one sample)',
      'a multisampled texture is not supported yet on the WebGL2 tier (`GlTextureImpl` constructor of `src/runtime/gl-draw/texture.ts`)',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUTextureDescriptor.dimension`',
    covers: ['GPUTextureDescriptor.dimension'],
    evidence:
      'src/runtime/resources.ts#TextureOptions.dimension; src/runtime/gl-draw/texture.ts#GlTextureImpl.constructor',
    webgpu: gap(
      15,
      'typed in code; no test reads it on this target (Rule 11.18): no rt.texture call on WebGPU gives a dimension (src/runtime/resources.ts:229); 2d and 3d; the runtime makes no 1d texture (src/runtime/resources.ts:23); texture_1d is shipped as a WGSL spelling (roadmap 12, docs/roadmap.md:225); roadmap 13c names storage 1d textures (docs/roadmap.md:229)',
      645,
    ),
    webgl2: gap(
      15,
      'typed in code; no test reads it on this target (Rule 11.18): the WebGL2 tier refuses a dimension other than 2d with layers (`GlTextureImpl` constructor of `src/runtime/gl-draw/texture.ts`), and no test reads the member; also: 1d is refused (Rule 10.5); 3d is refused (Rule 11.11, `GlTextureImpl` constructor of `src/runtime/gl-draw/texture.ts`); typed for 2d',
      645,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUTextureDescriptor.format`',
    covers: ['GPUTextureDescriptor.format'],
    evidence:
      'src/runtime/resources.ts#TextureOptions.format|TextureImpl~"format: o.format"; src/runtime/gl-draw/texture.ts#GlTextureImpl.constructor; src/rhi/webgl2/texture-ops.ts#createGlTexture~"formatOf"; src/rhi/webgl2.ts#formatOf|textureKindOf',
    webgpu: andGap(
      typed(
        'src/runtime/runtime.test.ts',
        'size, format, dimension (2d, 3d), sampleCount and storage usage',
      ),
      6,
      'stencil8, depth24plus-stencil8 and depth32float-stencil8 have no stencil state; depth16unorm is a depth attachment that read() and readFloats() cannot copy (src/runtime/resources.ts:153-155); BC, ETC2, EAC and ASTC (52 names) have no upload path, and 0050 covers no compressed blocks (changes/0050-texture-write.md:187)',
      637,
    ),
    webgl2: andGap(
      typed(
        'journeys/hdr-target/journey.mjs',
        'typed for the formats formatOf accepts (`formatOf` of `src/rhi/webgl2.ts`; `GlTextureImpl` constructor of `src/runtime/gl-draw/texture.ts`)',
      ),
      6,
      'stencil8, depth24plus-stencil8 and depth32float-stencil8 have no stencil state, and texture() refuses stencil8 (`GlTextureImpl` constructor of `src/runtime/gl-draw/texture.ts`); depth16unorm cannot be copied by read() (src/runtime/resources.ts:153-155); BC, ETC2, EAC and ASTC (52 names) have no upload path (changes/0050-texture-write.md:187); r16, rg16 and rgba16 in unorm and snorm (6 names) and rgb9e5ufloat are refused by texture() (`GlTextureImpl` constructor of `src/runtime/gl-draw/texture.ts`) and are not measured; roadmap row 13b names the tier-1 formats (docs/roadmap.md:228), and the surface text lists the 16-bit snorm names among them (docs/use-typeshade-surface.md:5377-5381)',
      637,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUTextureDescriptor.usage`',
    covers: ['GPUTextureDescriptor.usage'],
    evidence:
      'src/runtime/resources.ts#TextureImpl~"const usage: RhiTextureUsage[]"; src/runtime/gl-draw/texture.ts#GlTextureImpl.constructor',
    webgpu: typed(
      'journeys/hdr-target/journey.mjs',
      'the usages the runtime sets: render attachment, texture binding, copy when one sample, storage when storage is true (src/runtime/resources.ts:223-225)',
    ),
    webgl2: na(
      'WebGL2 has no texture usage flags; storage: true asks for nothing more (`GlTextureImpl` constructor of `src/runtime/gl-draw/texture.ts`)',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUTextureDescriptor.viewFormats`',
    covers: ['GPUTextureDescriptor.viewFormats'],
    evidence:
      'src/runtime/resources.ts#TextureOptions|TextureImpl~"this.device.createTexture({"; src/runtime/program.ts#ProgramImpl~"return { native: v }"',
    webgpu: andGap(
      raw(
        'GPUTextureView',
        'the host makes a GPUTexture with view formats and passes a view in another format as a binding (src/runtime/program.ts:1842)',
      ),
      6,
      'not in TextureOptions; a typed texture takes no view formats',
      637,
    ),
    webgl2: gap(
      6,
      'not supported yet on the WebGL2 tier: a view in another format needs a copy of the texture',
      637,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUTextureDescriptor.textureBindingViewDimension`',
    covers: ['GPUTextureDescriptor.textureBindingViewDimension'],
    evidence:
      'src/runtime/resources.ts#TextureOptions|TextureImpl~"this.device.createTexture({"; src/runtime/program.ts#ProgramImpl~"return { native: v }"',
    webgpu: andGap(
      raw(
        'GPUTextureView',
        'the host passes a view with its own view dimension as a binding (src/runtime/program.ts:1842)',
      ),
      6,
      'not in TextureOptions; a typed texture takes no binding view dimension',
      637,
    ),
    webgl2: gap(
      6,
      'not supported yet on the WebGL2 tier: the view dimension can choose the sampler target the texture binds to',
      637,
    ),
  },
];
