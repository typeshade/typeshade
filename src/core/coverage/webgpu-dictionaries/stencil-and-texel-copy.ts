import { andGap, gap, na, raw, type Row, typed } from '../model.js';

export const STENCIL_AND_TEXEL_COPY_ROWS: readonly Row[] = [
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUStencilFaceState.compare`',
    covers: ['GPUStencilFaceState.compare'],
    evidence:
      'src/runtime/program.ts#StencilFaceState.compare (StencilFaceState); src/runtime/program.ts#stencilOf~"o[\'compare\']" (planOf); src/rhi/webgl2.ts#compareOf|drawStateOf~"f.compare"',
    webgpu: typed(
      'src/runtime/render-state-parity.test.ts',
      'RenderState.depth.stencil.compare; the pass of each draw in the journey',
    ),
    webgl2: typed(
      'journeys/pipeline-state',
      'RenderState.depth.stencil.compare; also src/runtime/gl-draw.test.ts',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUStencilFaceState.failOp`',
    covers: ['GPUStencilFaceState.failOp'],
    evidence:
      'src/runtime/program.ts#StencilFaceState.failOp (StencilFaceState); src/runtime/program.ts#stencilOf~"o[\'failOp\']" (planOf); src/rhi/webgl2.ts#drawStateOf~"f.failOp"',
    webgpu: typed(
      'src/runtime/render-state-parity.test.ts',
      'RenderState.depth.stencil.failOp; the pass of each draw in the journey',
    ),
    webgl2: typed(
      'journeys/pipeline-state',
      'RenderState.depth.stencil.failOp; also src/runtime/gl-draw.test.ts',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUStencilFaceState.depthFailOp`',
    covers: ['GPUStencilFaceState.depthFailOp'],
    evidence:
      'src/runtime/program.ts#StencilFaceState.depthFailOp (StencilFaceState); src/runtime/program.ts#stencilOf~"o[\'depthFailOp\']" (planOf); src/rhi/webgl2.ts#drawStateOf~"f.depthFailOp"',
    webgpu: typed(
      'src/runtime/render-state-parity.test.ts',
      'RenderState.depth.stencil.depthFailOp; the pass of each draw in the journey',
    ),
    webgl2: typed(
      'journeys/pipeline-state',
      'RenderState.depth.stencil.depthFailOp; also src/runtime/gl-draw.test.ts',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUStencilFaceState.passOp`',
    covers: ['GPUStencilFaceState.passOp'],
    evidence:
      'src/runtime/program.ts#StencilFaceState.passOp (StencilFaceState); src/runtime/program.ts#stencilOf~"o[\'passOp\']" (planOf); src/rhi/webgl2.ts#drawStateOf~"f.passOp"',
    webgpu: typed(
      'src/runtime/render-state-parity.test.ts',
      'RenderState.depth.stencil.passOp; the pass of each draw in the journey',
    ),
    webgl2: typed(
      'journeys/pipeline-state',
      'RenderState.depth.stencil.passOp; also src/runtime/gl-draw.test.ts',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUStorageTextureBindingLayout.access`',
    covers: ['GPUStorageTextureBindingLayout.access'],
    evidence: 'src/runtime/program.ts#layoutEntry~"storageAccess"',
    webgpu: andGap(
      typed('scripts/compile-gate.ts', "from the binding's format and access"),
      6,
      'read_write beyond r32uint, r32sint and r32float is refused (TS8002); §14 row, docs/language-design.md:1504; roadmap 13b, docs/roadmap.md:228',
      162,
    ),
    webgl2: na(
      'WebGL2 has no bind group layout; its bindings are set by name. The binding kind itself is typed: see GPUStorageTextureAccess.',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUStorageTextureBindingLayout.format`',
    covers: ['GPUStorageTextureBindingLayout.format'],
    evidence: 'src/runtime/program.ts#layoutEntry~"storageFormat"',
    webgpu: andGap(
      typed('scripts/compile-gate.ts', "from the binding's format and access"),
      6,
      'read_write formats beyond r32uint, r32sint and r32float have no spelling; a host-feature capability or a refusal is open (docs/language-design.md:1504; roadmap 0.4 item 13b, docs/roadmap.md:228)',
      162,
    ),
    webgl2: na('WebGL2 has no bind group layout; its bindings are set by name'),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUStorageTextureBindingLayout.viewDimension`',
    covers: ['GPUStorageTextureBindingLayout.viewDimension'],
    evidence: 'src/runtime/program.ts#layoutEntry~"storageTexture: {"',
    webgpu: gap(
      15,
      "typed in code; no test reads it on this target (Rule 11.18): no test reads a storageTexture entry; the entry's viewDimension comes from the manifest's textureDim (src/runtime/program.ts:1353); from the binding's format and access; refused today with no rule number: storage 1d and 3d are not spelled (docs/language-design.md:1539; roadmap 0.4 item 13c, docs/roadmap.md:229)",
      645,
    ),
    webgl2: na(
      'WebGL2 has no bind group layout; its bindings are set by name. The binding kind itself is typed: see GPUTextureViewDimension.',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUTexelCopyBufferInfo.buffer`',
    covers: ['GPUTexelCopyBufferInfo.buffer'],
    evidence:
      'src/runtime/runtime.ts#RenderPass|Frame; src/rhi/webgl2.ts#GlDevice.readTexture|readTexels~"PIXEL_PACK_BUFFER"',
    webgpu: raw('Frame.encoder', 'Frame.encoder copies; Texture.read() is the typed readback'),
    webgl2: gap(
      6,
      'WebGL2 reads a texture into a buffer with readPixels on PIXEL_PACK_BUFFER; a readback into a PIXEL_PACK_BUFFER has no typed form; the runtime has no copy that takes a buffer info',
      637,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUTexelCopyBufferLayout.offset`',
    covers: ['GPUTexelCopyBufferLayout.offset'],
    evidence:
      'src/runtime/resources.ts#Texture.read|TextureImpl.read; src/rhi/webgpu.ts#WebGpuDevice.readTexture; src/rhi/webgl2.ts#GlDevice.readTexture|readTexels~"gl.readPixels(0, 0, w, h, f, t, 0)"',
    webgpu: gap(
      15,
      'typed in code; no test reads it on this target (Rule 11.18): no test sets or reads an offset on read() (src/rhi/webgpu.ts:322-326); rows tightly packed on read(); write() derives its layout from the format and takes no offset (changes/0050-texture-write.md:168)',
      645,
    ),
    webgl2: gap(
      15,
      'typed in code; no test reads it on this target (Rule 11.18): the WebGL2 read passes a literal 0 offset (`readTexels` of `src/rhi/webgl2/texel-readback.ts`); rows tightly packed on read(); write() derives its layout from the format and takes no host stride (changes/0050-texture-write.md:168)',
      645,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUTexelCopyBufferLayout.bytesPerRow`',
    covers: ['GPUTexelCopyBufferLayout.bytesPerRow'],
    evidence:
      'src/runtime/resources.ts#Texture.read|TextureImpl.read; src/rhi/webgpu.ts#WebGpuDevice.readTexture; src/rhi/webgl2.ts#GlDevice.readTexture|readTexels~"PACK_ALIGNMENT"',
    webgpu: typed(
      'src/runtime/runtime.test.ts',
      'rows tightly packed on read(); write() derives bytesPerRow from the format and takes no host stride (changes/0050-texture-write.md:168)',
    ),
    webgl2: gap(
      15,
      'typed in code; no test reads it on this target (Rule 11.18): the WebGL2 read has no row stride; readPixels packs the rows (`readTexels` of `src/rhi/webgl2.ts`); rows tightly packed on read(); write() derives its layout from the format and takes no host stride (changes/0050-texture-write.md:168)',
      645,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUTexelCopyBufferLayout.rowsPerImage`',
    covers: ['GPUTexelCopyBufferLayout.rowsPerImage'],
    evidence:
      'src/runtime/resources.ts#Texture.read|TextureImpl.read; src/rhi/webgpu.ts#WebGpuDevice.readTexture; src/rhi/webgl2.ts#GlDevice.readTexture|readTexels~"gl.readPixels(0, 0, w, h, f, t, 0)"',
    webgpu: gap(
      15,
      'typed in code; no test reads it on this target (Rule 11.18): the one-layer read sets no rowsPerImage (src/runtime/resources.ts:286); rows tightly packed on read(); write() derives its layout from the format and takes no offset (changes/0050-texture-write.md:168)',
      645,
    ),
    webgl2: gap(
      15,
      'typed in code; no test reads it on this target (Rule 11.18): the WebGL2 read has no image height (`readTexels` of `src/rhi/webgl2.ts`); rows tightly packed on read(); write() derives its layout from the format and takes no host stride (changes/0050-texture-write.md:168)',
      645,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUTexelCopyTextureInfo.texture`',
    covers: ['GPUTexelCopyTextureInfo.texture'],
    evidence:
      'src/runtime/resources.ts#TextureImpl.destroy; src/rhi/webgl2.ts#GlDevice.readTexture|readTexels~"gl.readPixels("',
    webgpu: typed(
      'src/runtime/host-texture-write.test.ts',
      'read({ layer }) and write(data, { layer }) copy one layer of level 0; also journeys/texture-write',
    ),
    webgl2: andGap(
      typed(
        'src/rhi/webgl2-texture-region.test.ts',
        'read({ layer }) and write(data, { layer }) copy layer 0; also journeys/texture-write',
      ),
      6,
      'a layer past 0: the tier makes no layered texture yet (changes/0050-texture-write.md:243)',
      637,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUTexelCopyTextureInfo.mipLevel`',
    covers: ['GPUTexelCopyTextureInfo.mipLevel'],
    evidence:
      'src/runtime/resources.ts#TextureImpl.destroy; src/rhi/webgl2.ts#GlDevice.readTexture|readTexels~"gl.framebufferTexture2D(gl.READ_FRAMEBUFFER"',
    webgpu: gap(
      6,
      'read() and write() take mipLevel and refuse a level past 0, since a Texture that device.texture() makes has one level until change 0177 M2 (changes/0050-texture-write.md:388)',
      637,
    ),
    webgl2: gap(
      6,
      'read() and write() take mipLevel and refuse a level past 0, since a Texture that device.texture() makes has one level until change 0177 M2; the RHI takes a level (`readGlTexture` and `writeGlTexture` of `src/rhi/webgl2/texture-ops.ts`, change 0177 M1) (changes/0050-texture-write.md:388)',
      637,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUTexelCopyTextureInfo.origin`',
    covers: ['GPUTexelCopyTextureInfo.origin'],
    evidence:
      'src/runtime/resources.ts#TextureImpl.destroy; src/rhi/webgl2.ts#GlDevice.readTexture|readTexels~"gl.readPixels(0, 0, w, h, f, t, 0)"',
    webgpu: andGap(
      typed('src/runtime/host-texture-write.test.ts', 'the origin option of Texture.write()'),
      6,
      'a read at another origin has no typed spelling: read() copies the whole level (changes/0050-texture-write.md:245)',
      637,
    ),
    webgl2: andGap(
      typed('src/rhi/webgl2-texture-region.test.ts', 'the origin option of Texture.write()'),
      6,
      'a read at another origin has no typed spelling: readPixels starts at (0, 0) as a literal (`readTexels` of `src/rhi/webgl2/texel-readback.ts`) (changes/0050-texture-write.md:245)',
      637,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUTexelCopyTextureInfo.aspect`',
    covers: ['GPUTexelCopyTextureInfo.aspect'],
    evidence:
      'src/runtime/resources.ts#TextureImpl.destroy; src/runtime/gl-draw/texture.ts#GlTextureImpl.readFloats; src/rhi/webgl2.ts#BLIT_VS|depthToColour',
    webgpu: andGap(
      typed('src/runtime/runtime.test.ts', 'read() copies level 0 of one layer'),
      6,
      'the stencil-only aspect has no typed spelling; the runtime copies only the depth-only aspect of depth32float (src/rhi/webgpu.ts:323)',
      637,
    ),
    webgl2: andGap(
      typed('scripts/compile-gate.ts', 'read() copies level 0 of one layer'),
      6,
      'the stencil-only aspect has no typed spelling; WebGL2 reads depth through a copy to r32float and refuses other depth formats (`GlTextureImpl.readFloats` of `src/runtime/gl-draw/texture.ts`; `depthToColour` of `src/rhi/webgl2.ts`)',
      637,
    ),
  },
];
