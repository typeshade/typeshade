import { andGap, gap, na, raw, refused, type Row, typed } from '../model.js';

export const DEVICE_CREATORS_ROWS: readonly Row[] = [
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUDevice.createBuffer()`',
    covers: ['GPUDevice.createBuffer'],
    evidence:
      'src/runtime/program.ts#BufferPool.take; src/core/host-entry.ts#storageBuffer|zeroedBuffer; src/runtime/gl-draw/drawing.ts#GlDrawing.uploaded; src/runtime/gl-draw/buffer-data.ts#fresh',
    webgpu: typed('src/runtime/runtime.test.ts'),
    webgl2: typed('scripts/compile-gate.ts'),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUDevice.createTexture()`',
    covers: ['GPUDevice.createTexture'],
    evidence:
      'src/runtime/resources.ts#TextureImpl~"createTexture"; src/runtime/gl.ts#GlRuntimeImpl.texture; src/rhi/webgl2/texture-ops.ts#createGlTexture',
    webgpu: typed('journeys/engine/engine.mjs', 'device.texture()'),
    webgl2: typed('scripts/compile-gate.ts', 'device.texture()'),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUDevice.createSampler()`',
    covers: ['GPUDevice.createSampler'],
    evidence:
      'src/runtime/resources.ts#SamplerImpl; src/rhi/webgpu/texture-ops.ts#createSampler; src/runtime/gl.ts#GlRuntimeImpl.sampler; src/runtime/gl-draw/sampler.ts#GlSamplerImpl',
    webgpu: typed('journeys/engine/engine.mjs', 'device.sampler()'),
    webgl2: typed('scripts/compile-gate.ts', 'device.sampler()'),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUDevice.importExternalTexture()`',
    covers: ['GPUDevice.importExternalTexture'],
    evidence: 'docs/language-design.md:1539',
    webgpu: gap(
      12,
      'refused today with no rule number: texture_external is not spelled on this tree (Appendix A); roadmap 13c names it (docs/roadmap.md:229)',
      162,
    ),
    webgl2: na('the WebGPU external texture import; WebGL2 has no external texture object'),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUDevice.createBindGroupLayout()`',
    covers: ['GPUDevice.createBindGroupLayout'],
    evidence:
      'src/runtime/program.ts#ProgramImpl~"createBindGroupLayout"; src/rhi/webgpu.ts#WebGpuDevice.createBindGroupLayout',
    webgpu: typed('src/runtime/runtime.test.ts'),
    webgl2: na('a WebGPU API object, not a capability: WebGL2 has no bind group layout object'),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUDevice.createPipelineLayout()`',
    covers: ['GPUDevice.createPipelineLayout'],
    evidence: 'src/runtime/program.ts#ProgramImpl~"layouts.push(layout)"',
    webgpu: typed('journeys/textures/journey.mjs'),
    webgl2: na('a WebGPU API object, not a capability: WebGL2 has no pipeline layout object'),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUDevice.createBindGroup()`',
    covers: ['GPUDevice.createBindGroup'],
    evidence: 'src/runtime/runtime.ts#RuntimeImpl.bindGroup',
    webgpu: typed('src/runtime/runtime.test.ts'),
    webgl2: na('a WebGPU API object, not a capability: WebGL2 has no bind group object'),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUDevice.createShaderModule()`',
    covers: ['GPUDevice.createShaderModule'],
    evidence: 'src/runtime/program.ts#ProgramImpl.constructor',
    webgpu: typed('src/runtime/runtime.test.ts'),
    webgl2: na(
      'a WebGPU API object, not a capability: WebGL2 has no shader module object; a program compiles its source with createShader',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUDevice.createComputePipeline()`',
    covers: ['GPUDevice.createComputePipeline'],
    evidence:
      'src/runtime/program.ts#ProgramImpl~"createComputePipeline"; src/runtime/gl.ts#GlProgramImpl.compute',
    webgpu: typed('src/runtime/runtime.test.ts', 'the async form is used'),
    webgl2: typed(
      'journeys/mesh-raycast/journey.mjs',
      'the WebGL2 compute entry is a program linked when it is made',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUDevice.createRenderPipeline()`',
    covers: ['GPUDevice.createRenderPipeline'],
    evidence:
      'src/runtime/program.ts#ProgramImpl.render; src/runtime/gl.ts#GlProgramImpl.render; src/runtime/gl-draw/render-programs.ts#GlRenderPrograms~"createRenderPipeline"',
    webgpu: typed('src/runtime/runtime.test.ts', 'the async form is used'),
    webgl2: typed(
      'scripts/compile-gate.ts',
      'the WebGL2 render pipeline is a program linked when it is made',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUDevice.createComputePipelineAsync()`',
    covers: ['GPUDevice.createComputePipelineAsync'],
    evidence: 'src/rhi/webgpu.ts#WebGpuDevice.createComputePipeline~"createComputePipelineAsync"',
    webgpu: typed('src/runtime/runtime.test.ts'),
    webgl2: na(
      'a WebGPU API object, not a capability: WebGL2 has no asynchronous pipeline creation; a WebGL2 program is linked when it is made',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUDevice.createRenderPipelineAsync()`',
    covers: ['GPUDevice.createRenderPipelineAsync'],
    evidence: 'src/runtime/program.ts#ProgramImpl.render',
    webgpu: typed('src/runtime/runtime.test.ts'),
    webgl2: na(
      'a WebGPU API object, not a capability: WebGL2 has no asynchronous pipeline creation; a WebGL2 program is linked when it is made',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUDevice.createCommandEncoder()`',
    covers: ['GPUDevice.createCommandEncoder'],
    evidence: 'src/runtime/runtime.ts#RuntimeImpl.load; src/runtime/gl.ts#GlFrameImpl.encoder',
    webgpu: typed('src/runtime/runtime.test.ts', 'device.frame()'),
    webgl2: refused('Rule 11.11', 'device.frame()', 'the WebGL2 tier refuses a GPUCommandEncoder'),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUDevice.createRenderBundleEncoder()`',
    covers: ['GPUDevice.createRenderBundleEncoder'],
    evidence: 'src/runtime/device/types.ts#Device.native',
    webgpu: raw('Device.native', 'device.native'),
    webgl2: gap(
      1,
      'not supported yet on the WebGL2 tier: the runtime can record the draws of a bundle and replay them in each pass',
      2032,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUDevice.createQuerySet()`',
    covers: ['GPUDevice.createQuerySet'],
    evidence:
      'src/runtime/runtime.ts#Frame.encoder|RenderPass.raw; src/runtime/device/types.ts#Device.native; src/runtime/gl.ts#GlFrameImpl.record|GlFrameImpl.submit',
    webgpu: andGap(
      raw(
        'Device.native',
        'the host creates the query set on the runtime device, and its own pass uses it',
      ),
      4,
      'no typed spelling creates a query set; issue 542 tracks timestamps only',
      542,
    ),
    webgl2: gap(
      4,
      'a typed query is not supported yet on the WebGL2 tier (Rule 11.11); the frame runs its draws after submit() returns (`GlFrameImpl.record` and `GlFrameImpl.submit` of `src/runtime/gl.ts`), so a query the host begins earlier wraps none; issue 542 tracks timestamps only',
      542,
    ),
  },
];
