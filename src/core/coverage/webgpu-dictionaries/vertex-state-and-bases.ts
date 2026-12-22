import { andGap, gap, na, raw, type Row, typed } from '../model.js';

export const VERTEX_STATE_AND_BASES_ROWS: readonly Row[] = [
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUUncapturedErrorEventInit.error`',
    covers: ['GPUUncapturedErrorEventInit.error'],
    evidence: 'src/runtime/device/types.ts#Device.native',
    webgpu: andGap(
      raw('Device.native', 'the host listens for the event on device.native'),
      8,
      'no typed uncaptured-error event',
      639,
    ),
    webgl2: gap(
      8,
      'not supported yet on the WebGL2 tier: the runtime raises no event for a GL error',
      639,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUVertexAttribute.format`',
    covers: ['GPUVertexAttribute.format'],
    evidence:
      'src/core/vertex-layout.ts#vertexFormat|keyedVertexSlots~"format: fmt.format"; src/rhi/webgl2.ts#GlRenderPass~"glVertexFormat(a.format)"',
    webgpu: andGap(
      typed(
        'src/compiler/ts/vertex-layout.test.ts',
        'from @location inputs, tightly packed (Rule 6.8)',
      ),
      2,
      '8/16-bit, normalized, float16 and packed formats have no typed spelling (`vertexFormat` of `src/core/vertex-layout.ts`)',
      633,
    ),
    webgl2: andGap(
      typed('scripts/compile-gate.ts', 'from @location inputs, tightly packed (Rule 6.8)'),
      2,
      '8/16-bit, normalized, float16 and packed formats have no typed spelling (`vertexFormat` of `src/core/vertex-layout.ts`)',
      633,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUVertexAttribute.offset`',
    covers: ['GPUVertexAttribute.offset'],
    evidence:
      'src/core/vertex-layout.ts#keyedVertexSlots~"offset += fmt.size"; src/rhi/webgl2.ts#GlRenderPass~"vertexAttribPointer"',
    webgpu: typed(
      'src/compiler/ts/vertex-layout.test.ts',
      'from @location inputs, tightly packed (Rule 6.8)',
    ),
    webgl2: typed(
      'scripts/compile-gate.ts',
      'the RHI leg (scripts/rhi-conformance-arm.ts): read by the RHI conformance interpolation cases on WebGL2: two attributes at offsets 0 and 16, locations 0 and 1, stride 28',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUVertexAttribute.shaderLocation`',
    covers: ['GPUVertexAttribute.shaderLocation'],
    evidence:
      'src/core/vertex-layout.ts#keyedVertexSlots~"add(inputSlotKey({ param: p.name }), p.name, p.location, p.type)"|locatedFields; src/rhi/webgl2.ts#GlRenderPass~"vertexAttribPointer"',
    webgpu: typed(
      'src/compiler/ts/vertex-layout.test.ts',
      'from @location inputs, tightly packed (Rule 6.8)',
    ),
    webgl2: typed(
      'scripts/compile-gate.ts',
      'the RHI leg (scripts/rhi-conformance-arm.ts): read by the RHI conformance interpolation cases on WebGL2: two attributes at offsets 0 and 16, locations 0 and 1, stride 28',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUVertexBufferLayout.arrayStride`',
    covers: ['GPUVertexBufferLayout.arrayStride'],
    evidence:
      'src/core/vertex-layout.ts#keyedVertexSlots~"arrayStride: offset"; src/rhi/webgl2.ts#GlRenderPass~"vertexAttribPointer"',
    webgpu: typed('src/compiler/ts/vertex-layout.test.ts', 'one buffer, stepMode vertex'),
    webgl2: typed(
      'scripts/compile-gate.ts',
      'the RHI leg (scripts/rhi-conformance-arm.ts): read by the RHI conformance interpolation cases on WebGL2: two attributes at offsets 0 and 16, locations 0 and 1, stride 28',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUVertexBufferLayout.stepMode`',
    covers: ['GPUVertexBufferLayout.stepMode'],
    evidence: 'src/core/vertex-layout.ts#GpuVertexLayout',
    webgpu: gap(2, 'vertex only; per-instance attributes read instance_index instead', 633),
    webgl2: gap(2, 'vertex only; per-instance attributes read instance_index instead', 633),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUVertexBufferLayout.attributes`',
    covers: ['GPUVertexBufferLayout.attributes'],
    evidence:
      'src/core/vertex-layout.ts#keyedVertexSlots~"attributes.push"; src/rhi/webgl2.ts#GlRenderPass~"layout.attributes"',
    webgpu: typed('src/compiler/ts/vertex-layout.test.ts', 'one buffer, stepMode vertex'),
    webgl2: typed('scripts/compile-gate.ts', 'one buffer, stepMode vertex'),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUVertexState.buffers`',
    covers: ['GPUVertexState.buffers'],
    evidence: 'src/core/vertex-layout.ts#vertexLayoutOf',
    webgpu: andGap(
      typed('scripts/compile-gate.ts', 'one buffer, stepMode vertex'),
      2,
      'several vertex buffers have no spelling',
      633,
    ),
    webgl2: andGap(
      typed('scripts/compile-gate.ts', 'one buffer, stepMode vertex'),
      2,
      'several vertex buffers have no spelling',
      633,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUObjectBase.label`',
    covers: ['GPUObjectBase.label'],
    evidence: 'node_modules/@webgpu/types/dist/index.d.ts:1995',
    webgpu: na('a debugging label the runtime does not set'),
    webgl2: na('a debugging label the runtime does not set'),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUPipelineBase.getBindGroupLayout()`',
    covers: ['GPUPipelineBase.getBindGroupLayout'],
    evidence:
      'src/runtime/program.ts#ComputePipeline|RenderPipeline|ProgramImpl~"createBindGroupLayout"',
    webgpu: gap(
      7,
      'no typed or raw surface returns a pipeline layout; the layouts come from the manifest (src/runtime/program.ts:1550); host-placed groups have no spelling; roadmap B3 names the layout of automatic state binding (docs/roadmap.md:257)',
      638,
    ),
    webgl2: na('WebGL2 has no bind group layout; its bindings are set by name'),
  },
];
