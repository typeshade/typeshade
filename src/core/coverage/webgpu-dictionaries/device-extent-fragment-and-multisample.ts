import { andGap, gap, na, planned, refused, type Row, typed } from '../model.js';

export const DEVICE_EXTENT_FRAGMENT_AND_MULTISAMPLE_ROWS: readonly Row[] = [
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUDeviceDescriptor.requiredFeatures`',
    covers: ['GPUDeviceDescriptor.requiredFeatures'],
    evidence: 'src/runtime/runtime/request-own-device.ts#requestOwnDevice~"requiredFeatures"',
    webgpu: gap(
      15,
      'typed in code; no test reads it on this target (Rule 11.18): no test reads the features the runtime requests (src/runtime/runtime.ts:659); requiredFeatures from programs; requiredLimits has its own row; float32-filterable and float32-blendable have no "use typeshade" spelling (surface §50); depth32float-stencil8, texture-compression-bc, texture-compression-bc-sliced-3d, texture-compression-etc2, texture-compression-astc, texture-compression-astc-sliced-3d, rg11b10ufloat-renderable, texture-component-swizzle and texture-compression-unaligned have no typed spelling; no adapter reachable from this repository reports texture-formats-tier1, and both Chromium builds refuse every tiered format at every storage access mode (docs/use-typeshade-surface.md:5377-5381); texture-formats-tier2 is not measured. Roadmap 13b names the tier-1 formats as shipped (docs/roadmap.md:228). §14 asks whether read_write storage formats are a host-feature capability or refused (docs/language-design.md:1504), and the surface text places them in the same position (docs/use-typeshade-surface.md:5377-5381). Other parts of this enum: depth-clip-control (group 1); timestamp-query (group 4); indirect-first-instance (group 5); the subgroup functions (group 13, docs/language-design.md:1506; docs/roadmap.md:306); subgroup-size-control (group 12, docs/language-design.md:1506; docs/roadmap.md:306); atomic-vec2u-min-max (group 9, docs/roadmap.md:304)',
      645,
    ),
    webgl2: na('WebGL2 has no device features to require; its extensions are table D'),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUDeviceDescriptor.requiredLimits`',
    covers: ['GPUDeviceDescriptor.requiredLimits'],
    evidence: 'changes/0051-device-limits.md:269, 415-416',
    webgpu: planned('0051'),
    webgl2: gap(
      8,
      'WebGPU limits do not apply to WebGL2 (changes/0051-device-limits.md:415-416); the WebGL2 limits have no spelling',
      541,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUDeviceDescriptor.defaultQueue`',
    covers: ['GPUDeviceDescriptor.defaultQueue'],
    evidence: 'node_modules/@webgpu/types/dist/index.d.ts:987',
    webgpu: na('a label the runtime does not set'),
    webgl2: na('a label the runtime does not set'),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUExtent3DDict.width`',
    covers: ['GPUExtent3DDict.width'],
    evidence:
      'src/runtime/resources.ts#TextureOptions; src/rhi/webgl2/texture-ops.ts#createGlTexture~"texStorage2D"',
    webgpu: typed('src/runtime/runtime.test.ts', 'TextureOptions.size'),
    webgl2: typed('journeys/emit-options/journey.mjs', 'TextureOptions.size'),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUExtent3DDict.height`',
    covers: ['GPUExtent3DDict.height'],
    evidence:
      'src/runtime/resources.ts#TextureOptions; src/rhi/webgl2/texture-ops.ts#createGlTexture~"texStorage2D"',
    webgpu: typed('src/runtime/runtime.test.ts', 'TextureOptions.size'),
    webgl2: typed('journeys/emit-options/journey.mjs', 'TextureOptions.size'),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUExtent3DDict.depthOrArrayLayers`',
    covers: ['GPUExtent3DDict.depthOrArrayLayers'],
    evidence:
      'src/runtime/resources.ts#TextureOptions; src/runtime/gl-draw/texture.ts#GlTextureImpl.constructor',
    webgpu: gap(
      15,
      'typed in code; no test reads it on this target (Rule 11.18): no WebGPU rt.texture call gives a third size entry (src/runtime/resources.ts:226-232); TextureOptions.size',
      645,
    ),
    webgl2: refused(
      'Rule 11.11',
      'size [width, height]',
      'an array or a 3D texture is not here (`GlTextureImpl` constructor of `src/runtime/gl-draw/texture.ts`); the read-back GPUTexture.depthOrArrayLayers is typed for one layer',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary',
    name: '`GPUExternalTextureBindingLayout`',
    covers: ['GPUExternalTextureBindingLayout'],
    evidence: 'docs/language-design.md:1539',
    webgpu: gap(
      12,
      'refused today with no rule number: texture_external is not spelled (docs/language-design.md:1539; roadmap 0.4 item 13c, docs/roadmap.md:229)',
      162,
    ),
    webgl2: gap(
      6,
      'not supported yet on the WebGL2 tier: a video frame can be uploaded to a texture for each frame',
      162,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUExternalTextureDescriptor.source`',
    covers: ['GPUExternalTextureDescriptor.source'],
    evidence: 'docs/language-design.md:1539',
    webgpu: gap(
      12,
      'refused today with no rule number: texture_external is not spelled (docs/language-design.md:1539; roadmap 0.4 item 13c, docs/roadmap.md:229)',
      162,
    ),
    webgl2: gap(
      6,
      'not supported yet on the WebGL2 tier: a video frame can be uploaded to a texture for each frame',
      162,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUExternalTextureDescriptor.colorSpace`',
    covers: ['GPUExternalTextureDescriptor.colorSpace'],
    evidence: 'docs/language-design.md:1539',
    webgpu: gap(
      12,
      'refused today with no rule number: texture_external is not spelled (docs/language-design.md:1539; roadmap 0.4 item 13c, docs/roadmap.md:229)',
      162,
    ),
    webgl2: gap(
      6,
      'not supported yet on the WebGL2 tier: a video frame can be uploaded to a texture for each frame',
      162,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUFragmentState.targets`',
    covers: ['GPUFragmentState.targets'],
    evidence:
      'src/runtime/program.ts#RenderState.fragment|RenderState.targets; src/runtime/program.ts#ProgramImpl~"targets: plan.targets"',
    webgpu: typed('src/runtime/runtime.test.ts', 'RenderState.fragment and targets'),
    webgl2: typed(
      'scripts/compile-gate.ts',
      'the RHI leg (scripts/rhi-conformance-arm.ts): read by the RHI conformance case "the blend constant: a target blended as the constant alone" on WebGL2',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUMultisampleState.count`',
    covers: ['GPUMultisampleState.count'],
    evidence:
      'src/runtime/program.ts#RenderState.multisample~"count"; src/runtime/gl-draw/render-programs.ts#GlRenderPrograms~"a multisampled target is not supported"',
    webgpu: gap(
      15,
      'typed in code; no test reads it on this target (Rule 11.18): no WebGPU pipeline or texture with a count above 1 is created in the tree (src/rhi/webgpu.ts:222-231); count only; the WebGL2 tier draws with one sample',
      645,
    ),
    webgl2: refused(
      'Rule 11.11',
      'omit multisample (one sample, the default)',
      'the WebGL2 tier draws with one sample for now; a multisampled target is not supported yet (`GlRenderPrograms` of `src/runtime/gl-draw/render-programs.ts`)',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUMultisampleState.mask`',
    covers: ['GPUMultisampleState.mask'],
    evidence:
      'src/runtime/program.ts#RenderState.multisample~"mask" (RenderState.multisample.mask); src/rhi/webgpu.ts#multisampleOf (multisampleOf); src/runtime/gl-draw/render-pipeline.ts#GlRenderPipelineImpl~"sampleMask" (the draw a sample mask drops)',
    webgpu: andGap(
      typed(
        'journeys/pipeline-state',
        'RenderState.multisample.mask at count 1; also src/runtime/runtime.test.ts',
      ),
      3,
      'a multisample.mask with a count above 1 is refused on both tiers (proposal 0064)',
      634,
    ),
    webgl2: andGap(
      typed(
        'journeys/pipeline-state',
        'RenderState.multisample.mask at count 1; also src/runtime/gl-draw.test.ts',
      ),
      3,
      'a multisample.mask with a count above 1 is refused on both tiers (proposal 0064)',
      634,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUMultisampleState.alphaToCoverageEnabled`',
    covers: ['GPUMultisampleState.alphaToCoverageEnabled'],
    evidence: 'src/runtime/program.ts#RenderState.multisample',
    webgpu: gap(1, 'alpha-to-coverage has no spelling; WebGL2 SAMPLE_ALPHA_TO_COVERAGE', 632),
    webgl2: gap(1, 'alpha-to-coverage has no spelling; WebGL2 SAMPLE_ALPHA_TO_COVERAGE', 632),
  },
];
