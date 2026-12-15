import { andGap, gap, na, raw, type Row, typed } from '../model.js';

export const BLEND_AND_BUFFER_ROWS: readonly Row[] = [
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUBlendComponent.operation`',
    covers: ['GPUBlendComponent.operation'],
    evidence:
      'src/runtime/program.ts#Bindings; src/runtime/gl-draw/render-programs.ts#checkState~"GL_BLEND_OPERATION"|GlRenderPrograms~"plan.targets"; src/rhi/webgl2.ts#setState~"blendEquationSeparate"',
    webgpu: gap(
      15,
      'typed in code; no test reads it on this target (Rule 11.18): no test sets a blend on WebGPU; TargetState.blend is GPUBlendState passed through and checked',
      645,
    ),
    webgl2: typed(
      'scripts/compile-gate.ts',
      'the RHI leg (scripts/rhi-conformance-arm.ts): read by the RHI conformance case "the blend constant: a target blended as the constant alone" on WebGL2',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUBlendComponent.srcFactor`',
    covers: ['GPUBlendComponent.srcFactor'],
    evidence:
      'src/runtime/program.ts#Bindings; src/runtime/gl-draw/render-programs.ts#checkState~"GL_BLEND_FACTOR"|GlRenderPrograms~"plan.targets"; src/rhi/webgl2.ts#setState~"blendFuncSeparate"',
    webgpu: gap(
      15,
      'typed in code; no test reads it on this target (Rule 11.18): no test sets a blend factor; TargetState.blend is GPUBlendState passed through and checked; constant factors read the blend constant, set by RenderPass.setBlendConstant or RenderState.blendConstant (src/runtime/program.ts:75-81)',
      645,
    ),
    webgl2: typed(
      'scripts/compile-gate.ts',
      'the RHI leg (scripts/rhi-conformance-arm.ts): read by the RHI conformance case "the blend constant: a target blended as the constant alone" on WebGL2',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUBlendComponent.dstFactor`',
    covers: ['GPUBlendComponent.dstFactor'],
    evidence:
      'src/runtime/program.ts#Bindings; src/runtime/gl-draw/render-programs.ts#checkState~"GL_BLEND_FACTOR"|GlRenderPrograms~"plan.targets"; src/rhi/webgl2.ts#setState~"blendFuncSeparate"',
    webgpu: gap(
      15,
      'typed in code; no test reads it on this target (Rule 11.18): no test sets a blend factor; TargetState.blend is GPUBlendState passed through and checked; constant factors read the blend constant, set by RenderPass.setBlendConstant or RenderState.blendConstant (src/runtime/program.ts:75-81)',
      645,
    ),
    webgl2: typed(
      'scripts/compile-gate.ts',
      'the RHI leg (scripts/rhi-conformance-arm.ts): read by the RHI conformance case "the blend constant: a target blended as the constant alone" on WebGL2',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUBlendState.color`',
    covers: ['GPUBlendState.color'],
    evidence:
      'src/runtime/program.ts#Bindings; src/runtime/gl-draw/render-programs.ts#checkState~"blend.color"|GlRenderPrograms~"plan.targets"; src/rhi/webgl2.ts#setState~"blendFuncSeparate"|setState~"blendEquationSeparate"',
    webgpu: gap(
      15,
      'typed in code; no test reads it on this target (Rule 11.18): no test sets a colour blend on WebGPU; TargetState.blend is GPUBlendState passed through and checked',
      645,
    ),
    webgl2: typed(
      'scripts/compile-gate.ts',
      'the RHI leg (scripts/rhi-conformance-arm.ts): read by the RHI conformance case "the blend constant: a target blended as the constant alone" on WebGL2',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUBlendState.alpha`',
    covers: ['GPUBlendState.alpha'],
    evidence:
      'src/runtime/program.ts#Bindings; src/runtime/gl-draw/render-programs.ts#checkState~"blend.alpha"|GlRenderPrograms~"plan.targets"; src/rhi/webgl2.ts#setState~"blendFuncSeparate"|setState~"blendEquationSeparate"',
    webgpu: gap(
      15,
      'typed in code; no test reads it on this target (Rule 11.18): no test sets an alpha blend on WebGPU; TargetState.blend is GPUBlendState passed through and checked',
      645,
    ),
    webgl2: typed(
      'scripts/compile-gate.ts',
      'the RHI leg (scripts/rhi-conformance-arm.ts): read by the RHI conformance case "the blend constant: a target blended as the constant alone" on WebGL2',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUBufferBinding.buffer`',
    covers: ['GPUBufferBinding.buffer'],
    evidence:
      'src/runtime/program.ts#ProgramImpl~"return { buffer: host }"; src/rhi/webgpu.ts#WebGpuDevice.createBindGroup~"buffer: native(r.buffer)"; src/runtime/gl-draw/render-pipeline.ts#GlRenderPipelineImpl~"buffer: host"; src/rhi/webgl2.ts#GlDevice.fromNative~"WebGLBuffer"',
    webgpu: andGap(
      typed(
        'src/runtime/runtime.test.ts',
        'a host value or a Buffer; also: raw (a host GPUBuffer, bound as is)',
      ),
      7,
      'whole-buffer binding only; a sub-range has no spelling',
      638,
    ),
    webgl2: andGap(
      typed(
        'journeys/plasma/journey.mjs',
        'a host value or a Buffer; also: raw (a host WebGLBuffer, bound as is)',
      ),
      7,
      'whole-buffer binding only; a sub-range has no spelling',
      638,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUBufferBinding.offset`',
    covers: ['GPUBufferBinding.offset'],
    evidence:
      'src/runtime/program.ts#ProgramImpl~"return v.size === undefined ? { buffer: v.buffer }"',
    webgpu: gap(7, 'whole-buffer binding only', 638),
    webgl2: gap(7, 'whole-buffer binding only', 638),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUBufferBinding.size`',
    covers: ['GPUBufferBinding.size'],
    evidence: 'src/runtime/program.ts#ProgramImpl~"{ buffer: v.buffer, size: v.size }"',
    webgpu: gap(7, 'whole-buffer binding only', 638),
    webgl2: gap(7, 'whole-buffer binding only', 638),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUBufferBindingLayout.type`',
    covers: ['GPUBufferBindingLayout.type'],
    evidence: 'src/runtime/program.ts#layoutEntry~"buffer: { type:"',
    webgpu: typed(
      'src/runtime/runtime.test.ts',
      'type from the binding (uniform, storage, read-only-storage)',
    ),
    webgl2: na(
      'WebGL2 has no bind group layout; its bindings are set by name. The binding kind itself is typed: see GPUBufferBindingType.',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUBufferBindingLayout.hasDynamicOffset`',
    covers: ['GPUBufferBindingLayout.hasDynamicOffset'],
    evidence: 'src/runtime/program.ts#layoutEntry~"buffer: { type:"',
    webgpu: gap(7, 'never set; a dynamic offset has no spelling', 638),
    webgl2: gap(
      7,
      'a dynamic offset has no spelling; WebGL2 binds a sub-range with bindBufferRange',
      638,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUBufferBindingLayout.minBindingSize`',
    covers: ['GPUBufferBindingLayout.minBindingSize'],
    evidence: 'src/runtime/program.ts#layoutEntry~"buffer: { type:"',
    webgpu: na("the runtime checks the host value's shape itself (Rule 11.11)"),
    webgl2: na('WebGL2 has no bind group layout; its bindings are set by name'),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUBufferDescriptor.size`',
    covers: ['GPUBufferDescriptor.size'],
    evidence:
      'src/core/resident.ts#makeResident; src/runtime/program.ts#BufferPool.take~"createBuffer({ size: rounded, usage })"; src/runtime/program/geometry-buffers.ts#uploadedGeometryBuffer~"rt.pool.take(size, [usage"; src/rhi/webgpu.ts#WebGpuDevice.constructor; src/runtime/gl-draw/buffer-data.ts#fresh; src/runtime/gl-draw/drawing.ts#GlDrawing.uploaded',
    webgpu: typed(
      'src/runtime/runtime.test.ts',
      'array() and plain host values make the buffers (Rules 8.21, 11.8)',
    ),
    webgl2: typed(
      'scripts/compile-gate.ts',
      'array() and plain host values make the buffers (Rules 8.21, 11.8)',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUBufferDescriptor.usage`',
    covers: ['GPUBufferDescriptor.usage'],
    evidence:
      'src/core/resident.ts#makeResident; src/runtime/program.ts#BufferPool.take~"createBuffer({ size: rounded, usage })"; src/runtime/program/geometry-buffers.ts#uploadedGeometryBuffer~"rt.pool.take(size, [usage"; src/rhi/webgpu.ts#WebGpuDevice.constructor; src/runtime/gl-draw/buffer-data.ts#fresh~"usage"; src/runtime/gl-draw/render-pipeline.ts#GlRenderPipelineImpl~"usage"',
    webgpu: typed(
      'src/runtime/runtime.test.ts',
      'array() and plain host values make the buffers (Rules 8.21, 11.8)',
    ),
    webgl2: na(
      'WebGL2 has no buffer usage flags; the runtime lists a usage in `fresh` of `src/runtime/gl-draw/buffer-data.ts`, and `GlDrawing.uploaded` sets none',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUBufferDescriptor.mappedAtCreation`',
    covers: ['GPUBufferDescriptor.mappedAtCreation'],
    evidence:
      'src/core/resident.ts#makeResident; src/runtime/program.ts#BufferPool.take~"createBuffer({ size: rounded, usage })"|ProgramImpl~"return { buffer: host }"; src/runtime/program/geometry-buffers.ts#uploadedGeometryBuffer~"return host"',
    webgpu: raw('GPUBuffer', 'a host GPUBuffer made with mappedAtCreation is bound as is'),
    webgl2: na('WebGL2 has no mapping at creation; a buffer is written with bufferSubData'),
  },
];
