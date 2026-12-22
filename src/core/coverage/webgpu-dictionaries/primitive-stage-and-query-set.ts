import { andGap, gap, na, raw, type Row, typed } from '../model.js';

export const PRIMITIVE_STAGE_AND_QUERY_SET_ROWS: readonly Row[] = [
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUPrimitiveState.topology`',
    covers: ['GPUPrimitiveState.topology'],
    evidence:
      'src/runtime/program.ts#RenderState.primitive~"topology"; src/rhi/webgl2.ts#GL_TOPOLOGY|drawStateOf~"GL_TOPOLOGY"',
    webgpu: gap(
      15,
      'typed in code; no test reads it on this target (Rule 11.18): no test sets a topology; the runtime writes the default (src/runtime/program.ts:1671; src/rhi/webgpu.ts:418-422); topology, cullMode, frontFace; a strip drawn with indices needs stripIndexFormat, which the runtime does not set (to measure)',
      645,
    ),
    webgl2: typed(
      'scripts/compile-gate.ts',
      'the RHI leg (scripts/rhi-conformance-arm.ts): read by the RHI conformance case "interpolation: flat on a triangle strip, from the first vertex of each triangle" on WebGL2',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUPrimitiveState.stripIndexFormat`',
    covers: ['GPUPrimitiveState.stripIndexFormat'],
    evidence: 'src/runtime/program.ts#planOf~"topology: (p[\'topology\']"',
    webgpu: gap(
      14,
      'a strip drawn with indices needs it; not set (inference: WebGPU validation would refuse; not measured)',
      644,
    ),
    webgl2: na('WebGL2 sets the index type in each drawElements call'),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUPrimitiveState.frontFace`',
    covers: ['GPUPrimitiveState.frontFace'],
    evidence:
      'src/runtime/program.ts#RenderState.primitive~"frontFace"; src/rhi/webgl2.ts#drawStateOf~"frontFace"|setState~"frontFace"',
    webgpu: gap(
      15,
      'typed in code; no test reads it on this target (Rule 11.18): no test sets frontFace; every draw uses ccw; topology, cullMode, frontFace',
      645,
    ),
    webgl2: typed(
      'scripts/compile-gate.ts',
      'the RHI leg (scripts/rhi-conformance-arm.ts): read by the RHI conformance case "culling: frontFace ccw in WebGPU clip space, the back face culled" on WebGL2',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUPrimitiveState.cullMode`',
    covers: ['GPUPrimitiveState.cullMode'],
    evidence:
      'src/runtime/program.ts#RenderState.primitive~"cullMode"; src/rhi/webgl2.ts#drawStateOf~"cullMode"|setState~"cullFace"',
    webgpu: gap(
      15,
      'typed in code; no test reads it on this target (Rule 11.18): no frame shows a cull mode; the only test that sets one checks a pipeline-cache key (src/runtime/runtime.test.ts:391); topology, cullMode, frontFace',
      645,
    ),
    webgl2: typed(
      'scripts/compile-gate.ts',
      'the RHI leg (scripts/rhi-conformance-arm.ts): read by the RHI conformance case "culling: frontFace ccw in WebGPU clip space, the back face culled" on WebGL2',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUPrimitiveState.unclippedDepth`',
    covers: ['GPUPrimitiveState.unclippedDepth'],
    evidence: 'src/runtime/program.ts#RenderState.primitive',
    webgpu: gap(1, 'feature depth-clip-control; WebGL2 EXT_depth_clamp', 632),
    webgl2: andGap(
      raw(
        'Device.native',
        'the host enables the clamp on device.native; the runtime sets and resets none',
      ),
      1,
      'unclippedDepth has no typed form',
      632,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUProgrammableStage.module`',
    covers: ['GPUProgrammableStage.module'],
    evidence:
      'src/runtime/program.ts#ProgramImpl.shaderModule|ProgramImpl~"module: this.shaderModule()"; src/rhi/webgpu.ts#WebGpuDevice.createComputePipeline|WebGpuDevice.createRenderPipeline',
    webgpu: typed(
      'journeys/overrides/journey.mjs',
      'module, entryPoint and constants from the manifest and RenderState.constants (change 0028)',
    ),
    webgl2: na("WebGL2 has no shader module; each stage is the manifest's GLSL"),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUProgrammableStage.entryPoint`',
    covers: ['GPUProgrammableStage.entryPoint'],
    evidence:
      'src/runtime/program.ts#entryOf|ProgramImpl~"entryPoint: vs.emitted"; src/runtime/gl-draw/render-programs.ts#GlRenderPrograms.render',
    webgpu: typed(
      'journeys/mnist/journey.mjs',
      'module, entryPoint and constants from the manifest and RenderState.constants (change 0028)',
    ),
    webgl2: typed(
      'journeys/mnist/journey.mjs',
      'module, entryPoint and constants from the manifest and RenderState.constants (change 0028)',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUProgrammableStage.constants`',
    covers: ['GPUProgrammableStage.constants'],
    evidence:
      'src/runtime/program.ts#RenderState.constants|ProgramImpl~"wgslConstants(this.manifest, plan.constants)"; src/runtime/gl-draw/render-programs.ts#GlRenderPrograms~"plan.constants"',
    webgpu: typed(
      'src/runtime/runtime.test.ts',
      'module, entryPoint and constants from the manifest and RenderState.constants (change 0028)',
    ),
    webgl2: typed(
      'src/runtime/runtime.test.ts',
      'module, entryPoint and constants from the manifest and RenderState.constants (change 0028)',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUQuerySetDescriptor.type`',
    covers: ['GPUQuerySetDescriptor.type'],
    evidence:
      'src/core/host-entry/request-device.ts#requestCallDevice~"want.features"; src/runtime/device/types.ts#Device.native',
    webgpu: andGap(
      raw(
        'Device.native',
        'the host makes its query set on device.native; a timestamp query set needs a device that has timestamp-query, passed with createDevice({ device })',
      ),
      4,
      'no typed spelling makes a query set; src/runtime makes none; issue 542 tracks timestamps only',
      542,
    ),
    webgl2: gap(
      4,
      'no query set; WebGL2 has beginQuery/EXT_disjoint_timer_query_webgl2; issue 542 tracks timestamps only',
      542,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUQuerySetDescriptor.count`',
    covers: ['GPUQuerySetDescriptor.count'],
    evidence:
      'src/core/host-entry/request-device.ts#requestCallDevice~"want.features"; src/runtime/device/types.ts#Device.native',
    webgpu: andGap(
      raw(
        'Device.native',
        'the host makes its query set on device.native; a timestamp query set needs a device that has timestamp-query, passed with createDevice({ device })',
      ),
      4,
      'no typed query set; issue 542 tracks timestamps only',
      542,
    ),
    webgl2: gap(
      4,
      'no query set; WebGL2 has beginQuery/EXT_disjoint_timer_query_webgl2; issue 542 tracks timestamps only',
      542,
    ),
  },
];
