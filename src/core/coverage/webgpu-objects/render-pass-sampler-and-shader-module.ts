import { andGap, gap, na, raw, type Row, typed } from '../model.js';

export const RENDER_PASS_SAMPLER_AND_SHADER_MODULE_ROWS: readonly Row[] = [
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPURenderPassEncoder.setViewport()`',
    covers: ['GPURenderPassEncoder.setViewport'],
    evidence:
      'src/runtime/runtime.ts#RenderPass.setViewport; src/runtime/gl-draw/pass.ts#GlPass.setViewport',
    webgpu: typed(
      'journeys/render-state',
      'RenderPass.setViewport; also src/runtime/runtime.test.ts',
    ),
    webgl2: andGap(
      typed('journeys/render-state', 'RenderPass.setViewport; also src/runtime/gl-draw.test.ts'),
      14,
      'a depth range other than 0 to 1 is refused for a fragment that writes frag_depth (proposal 0064, O6)',
      644,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPURenderPassEncoder.setScissorRect()`',
    covers: ['GPURenderPassEncoder.setScissorRect'],
    evidence:
      'src/runtime/runtime.ts#RenderPass.setScissorRect; src/runtime/gl-draw/pass.ts#GlPass.setScissorRect',
    webgpu: typed(
      'journeys/render-state',
      'RenderPass.setScissorRect; also src/runtime/runtime.test.ts',
    ),
    webgl2: typed(
      'journeys/render-state',
      'RenderPass.setScissorRect; also src/runtime/gl-draw.test.ts',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPURenderPassEncoder.setBlendConstant()`',
    covers: ['GPURenderPassEncoder.setBlendConstant'],
    evidence:
      'src/runtime/runtime.ts#RenderPass.setBlendConstant; src/runtime/gl-draw/pass.ts#GlPass.setBlendConstant; src/rhi/webgl2.ts#GlRenderPass.setBlendConstant (the blendColor call)',
    webgpu: typed(
      'journeys/render-state',
      'RenderPass.setBlendConstant; also src/runtime/runtime.test.ts',
    ),
    webgl2: typed(
      'journeys/render-state',
      'RenderPass.setBlendConstant; also src/runtime/gl-draw.test.ts',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPURenderPassEncoder.setStencilReference()`',
    covers: ['GPURenderPassEncoder.setStencilReference'],
    evidence:
      'src/runtime/runtime.ts#FramePass.setStencilReference (FramePass.setStencilReference); src/runtime/gl-draw/pass.ts#GlPass.setStencilReference',
    webgpu: typed(
      'journeys/pipeline-state',
      'RenderPass.setStencilReference; also src/runtime/runtime.test.ts',
    ),
    webgl2: typed(
      'journeys/pipeline-state',
      'RenderPass.setStencilReference; also src/runtime/gl-draw.test.ts',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPURenderPassEncoder.beginOcclusionQuery()`',
    covers: ['GPURenderPassEncoder.beginOcclusionQuery'],
    evidence:
      'src/runtime/runtime.ts#StencilAspect|RenderPass; src/runtime/program.ts#RenderPipeline.vertex|RenderPipeline.fragment; src/runtime/gl.ts#GlFrameImpl.record|GlFrameImpl.submit',
    webgpu: andGap(
      raw(
        'RenderPipeline.draw(pass, …)',
        'the host begins the query on its own pass, and RenderPipeline.draw(pass, …) records the draws into it',
      ),
      4,
      'no typed spelling begins an occlusion query',
      635,
    ),
    webgl2: gap(
      4,
      'a typed query is not supported yet on the WebGL2 tier (Rule 11.11); the frame runs its draws after submit() returns (`GlFrameImpl.record` and `GlFrameImpl.submit` of `src/runtime/gl.ts`), so a query the host begins earlier wraps none',
      635,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPURenderPassEncoder.endOcclusionQuery()`',
    covers: ['GPURenderPassEncoder.endOcclusionQuery'],
    evidence:
      'src/runtime/runtime.ts#StencilAspect|RenderPass; src/runtime/program.ts#RenderPipeline.vertex|RenderPipeline.fragment; src/runtime/gl.ts#GlFrameImpl.record|GlFrameImpl.submit',
    webgpu: andGap(
      raw(
        'RenderPipeline.draw(pass, …)',
        'the host ends the query on its own pass, and RenderPipeline.draw(pass, …) records the draws into it',
      ),
      4,
      'no typed spelling ends an occlusion query',
      635,
    ),
    webgl2: gap(
      4,
      'a typed query is not supported yet on the WebGL2 tier (Rule 11.11); the frame runs its draws after submit() returns (`GlFrameImpl.record` and `GlFrameImpl.submit` of `src/runtime/gl.ts`), so a query the host begins earlier wraps none',
      635,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPURenderPassEncoder.executeBundles()`',
    covers: ['GPURenderPassEncoder.executeBundles'],
    evidence: 'src/runtime/runtime.ts#StencilAspect|RenderPass',
    webgpu: raw('RenderPass.raw'),
    webgl2: gap(
      1,
      'not supported yet on the WebGL2 tier: the runtime can record the draws of a bundle and replay them in each pass',
      2032,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPURenderPassEncoder.end()`',
    covers: ['GPURenderPassEncoder.end'],
    evidence:
      'src/runtime/runtime.ts#Frame.pass; src/runtime/gl-draw/record-pass.ts#recordPass~"p.end(whole)"',
    webgpu: typed('src/runtime/runtime.test.ts', 'Frame.pass()'),
    webgl2: typed('scripts/compile-gate.ts', 'Frame.pass()'),
  },
  {
    table: 'A',
    kind: 'WebGPU interface',
    name: '`GPURenderPipeline`',
    covers: ['GPURenderPipeline'],
    evidence:
      'src/runtime/program.ts#ComputePipeline|RenderPipeline.vertex|RenderPipeline.fragment; src/rhi/webgl2.ts#GlDevice.createRenderPipeline|GlPipeline',
    webgpu: typed('src/runtime/runtime.test.ts', 'RenderPipeline'),
    webgl2: typed('scripts/compile-gate.ts', 'RenderPipeline'),
  },
  {
    table: 'A',
    kind: 'WebGPU interface',
    name: '`GPUSampler`',
    covers: ['GPUSampler'],
    evidence: 'src/runtime/resources.ts#Sampler; src/runtime/gl-draw/sampler.ts#GlSamplerImpl',
    webgpu: typed(
      'journeys/engine/engine.mjs',
      'Sampler, made by device.sampler(); also: Sampler.sampler is the GPUSampler (raw)',
    ),
    webgl2: typed('scripts/compile-gate.ts', 'Sampler, made by device.sampler()'),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUShaderModule.getCompilationInfo()`',
    covers: ['GPUShaderModule.getCompilationInfo'],
    evidence:
      'docs/language-design.md:1391-1395; src/core/gl-compute.ts#compile~"getShaderParameter"|compile~"getShaderInfoLog"',
    webgpu: na('Rule 12.6: the front end diagnoses at the source'),
    webgl2: na(
      'WebGL2 has no shader module object; a program reads its compile status with getShaderParameter and getShaderInfoLog',
    ),
  },
];
