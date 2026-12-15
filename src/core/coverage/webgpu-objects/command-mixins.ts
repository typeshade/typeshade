import { andGap, gap, na, raw, type Row, typed } from '../model.js';

export const COMMAND_MIXINS_ROWS: readonly Row[] = [
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUBindingCommandsMixin.setBindGroup()`',
    covers: ['GPUBindingCommandsMixin.setBindGroup'],
    evidence:
      'src/runtime/program.ts#ComputePipelineImpl~"pass.setBindGroup"; src/runtime/program.ts#RenderPipelineImpl~"pass.setBindGroup"',
    webgpu: andGap(
      typed('src/runtime/runtime.test.ts', 'setBindGroup by the runtime'),
      7,
      'dynamic offsets have no typed spelling',
      638,
    ),
    webgl2: na('a WebGPU API object, not a capability: WebGL2 has no bind group object'),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUBindingCommandsMixin.setImmediates()`',
    covers: ['GPUBindingCommandsMixin.setImmediates'],
    evidence: 'docs/use-typeshade-surface.md:5910',
    webgpu: gap(7, 'surface §50 (var<immediate> has no spelling)', 536),
    webgl2: gap(
      7,
      'not supported yet on the WebGL2 tier: a uniform of the program can carry the immediate data',
      536,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface',
    name: '`GPUCommandsMixin`',
    covers: ['GPUCommandsMixin'],
    evidence: 'node_modules/@webgpu/types/dist/index.d.ts:1971',
    webgpu: na('an empty mixin'),
    webgl2: na('an empty mixin'),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUDebugCommandsMixin.pushDebugGroup()`',
    covers: ['GPUDebugCommandsMixin.pushDebugGroup'],
    evidence: 'src/runtime/runtime.ts#RenderPass.raw|Frame.encoder',
    webgpu: raw('Frame.encoder', 'RenderPass.raw also reaches it'),
    webgl2: na('a WebGPU debug label; WebGL2 has no debug group command'),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUDebugCommandsMixin.popDebugGroup()`',
    covers: ['GPUDebugCommandsMixin.popDebugGroup'],
    evidence: 'src/runtime/runtime.ts#RenderPass.raw|Frame.encoder',
    webgpu: raw('Frame.encoder', 'RenderPass.raw also reaches it'),
    webgl2: na('a WebGPU debug label; WebGL2 has no debug group command'),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUDebugCommandsMixin.insertDebugMarker()`',
    covers: ['GPUDebugCommandsMixin.insertDebugMarker'],
    evidence: 'src/runtime/runtime.ts#RenderPass.raw|Frame.encoder',
    webgpu: raw('Frame.encoder', 'RenderPass.raw also reaches it'),
    webgl2: na('a WebGPU debug label; WebGL2 has no debug group command'),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPURenderCommandsMixin.setPipeline()`',
    covers: ['GPURenderCommandsMixin.setPipeline'],
    evidence:
      'src/runtime/program.ts#ComputePipelineImpl~"pass.setPipeline"|RenderPipelineImpl~"pass.setPipeline"; src/runtime/runtime.ts#RenderPass; src/runtime/gl-draw/render-pipeline.ts#GlRenderPipelineImpl~"p.setPipeline"',
    webgpu: typed(
      'src/runtime/runtime.test.ts',
      'draw(pipeline, bindings, geometry) sets the pipeline; the draw rows name what it lacks',
    ),
    webgl2: typed(
      'scripts/compile-gate.ts',
      'draw(pipeline, bindings, geometry) sets the pipeline; the draw rows name what it lacks',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPURenderCommandsMixin.setIndexBuffer()`',
    covers: ['GPURenderCommandsMixin.setIndexBuffer'],
    evidence:
      'src/runtime/geometry.ts#Geometry~"readonly indices?:"; src/rhi/webgl2.ts#GlRenderPass.setIndexBuffer',
    webgpu: typed('src/runtime/runtime.test.ts', 'Geometry.indices'),
    webgl2: typed('scripts/compile-gate.ts', 'Geometry.indices'),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPURenderCommandsMixin.setVertexBuffer()`',
    covers: ['GPURenderCommandsMixin.setVertexBuffer'],
    evidence:
      'src/runtime/geometry.ts#Geometry~"readonly vertices?:"; src/rhi/webgl2.ts#GlRenderPass.setVertexBuffer|GlRenderPass~"vertexAttribPointer"',
    webgpu: andGap(
      typed('src/runtime/runtime.test.ts', 'Geometry.vertices: one buffer'),
      2,
      'several vertex buffers have no typed spelling',
      633,
    ),
    webgl2: andGap(
      typed('scripts/compile-gate.ts', 'Geometry.vertices: one buffer'),
      2,
      'several vertex buffers have no typed spelling',
      633,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPURenderCommandsMixin.draw()`',
    covers: ['GPURenderCommandsMixin.draw'],
    evidence:
      'src/runtime/geometry.ts#Geometry~"readonly count: number"|Geometry~"readonly instances?: number"|Geometry~"readonly firstVertex?: number"|Geometry~"readonly firstInstance?: number"; src/runtime/gl-draw/render-pipeline.ts#GlRenderPipelineImpl~"drawDirect(p, geometry)"',
    webgpu: typed(
      'src/runtime/geometry-offsets.test.ts',
      'firstVertex and firstInstance; also journeys/draw-offsets',
    ),
    webgl2: typed(
      'src/runtime/geometry-offsets.test.ts',
      'firstVertex and firstInstance; also journeys/draw-offsets',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPURenderCommandsMixin.drawIndexed()`',
    covers: ['GPURenderCommandsMixin.drawIndexed'],
    evidence:
      'src/runtime/geometry.ts#Geometry~"readonly count: number"|Geometry~"readonly instances?: number"|Geometry~"readonly indices?:"|Geometry~"readonly firstIndex?: number"|Geometry~"readonly baseVertex?: number"|Geometry~"readonly firstInstance?: number"; src/runtime/gl-draw/render-pipeline.ts#GlRenderPipelineImpl~"drawDirect(p, geometry)"',
    webgpu: typed(
      'src/runtime/geometry-offsets.test.ts',
      'firstIndex, baseVertex and firstInstance',
    ),
    webgl2: typed(
      'src/runtime/geometry-offsets.test.ts',
      'firstIndex, baseVertex and firstInstance',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPURenderCommandsMixin.drawIndirect()`',
    covers: ['GPURenderCommandsMixin.drawIndirect'],
    evidence:
      'src/runtime/indirect-geometry.ts#drawRecord~"pass.drawIndirect"; src/runtime/gl-draw/host-record.ts#drawHostRecord~"pass.draw(count"',
    webgpu: typed(
      'src/runtime/draw-record.host.test.ts',
      'Geometry { indirect, offset }: the byte offset is 4 × offset; also journeys/indirect-draw; a record whose first instance is not 0 needs the device feature indirect-first-instance, and a device without it draws nothing (unmeasured, V16); src/runtime/draw-record.order.test.ts pins the same call with and without the feature',
    ),
    webgl2: typed(
      'src/runtime/draw-record.host.test.ts',
      'the runtime reads the host copy of the record when the pass runs and issues the plain draw; also journeys/indirect-draw',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPURenderCommandsMixin.drawIndexedIndirect()`',
    covers: ['GPURenderCommandsMixin.drawIndexedIndirect'],
    evidence:
      'src/runtime/indirect-geometry.ts#drawRecord~"pass.drawIndexedIndirect"; src/runtime/gl-draw/host-record.ts#drawHostRecord~"pass.drawIndexed(count"',
    webgpu: typed(
      'src/runtime/draw-record.host.test.ts',
      'Geometry { indirect, offset }: the byte offset is 4 × offset; also journeys/indirect-draw; a record whose first instance is not 0 needs the device feature indirect-first-instance, and a device without it draws nothing (unmeasured, V16); src/runtime/draw-record.order.test.ts pins the same call with and without the feature',
    ),
    webgl2: typed(
      'src/runtime/draw-record.host.test.ts',
      'the runtime reads the host copy of the record when the pass runs and issues the plain draw; also journeys/indirect-draw',
    ),
  },
];
