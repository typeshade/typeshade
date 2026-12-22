import { gap, na, raw, type Row, typed } from '../model.js';

export const BIND_GROUP_BUFFER_AND_CANVAS_CONTEXT_ROWS: readonly Row[] = [
  {
    table: 'A',
    kind: 'WebGPU interface',
    name: '`GPUBindGroup`',
    covers: ['GPUBindGroup'],
    evidence: 'src/runtime/runtime.ts#RuntimeImpl.bindGroup',
    webgpu: typed('src/runtime/runtime.test.ts', 'cached by identity'),
    webgl2: na('a WebGPU API object, not a capability: WebGL2 has no bind group object'),
  },
  {
    table: 'A',
    kind: 'WebGPU interface',
    name: '`GPUBindGroupLayout`',
    covers: ['GPUBindGroupLayout'],
    evidence: 'src/runtime/program.ts#ProgramImpl~"createBindGroupLayout"',
    webgpu: typed('src/runtime/runtime.test.ts', 'from the manifest'),
    webgl2: na('a WebGPU API object, not a capability: WebGL2 has no bind group layout object'),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUBuffer.size`',
    covers: ['GPUBuffer.size'],
    evidence: 'src/core/resident.ts#residentBrand|ElementView',
    webgpu: raw(
      'GPUBuffer',
      'the host reads the size of its own GPUBuffer; the typed Buffer returns no size',
    ),
    webgl2: na(
      'a WebGLBuffer has no size or usage member; the runtime sizes its buffers from the host value',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUBuffer.usage`',
    covers: ['GPUBuffer.usage'],
    evidence: 'src/core/resident.ts#residentBrand|ElementView',
    webgpu: raw(
      'GPUBuffer',
      'the host reads the usage of its own GPUBuffer; the typed Buffer returns no usage',
    ),
    webgl2: na(
      'a WebGLBuffer has no size or usage member; the runtime sizes its buffers from the host value',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUBuffer.mapState`',
    covers: ['GPUBuffer.mapState'],
    evidence:
      'src/core/resident.ts#ResidentArrayState.fresh; src/core/resident.ts#ResidentArrayState.sync',
    webgpu: raw(
      'GPUBuffer',
      'the host reads the map state of its own GPUBuffer; the typed Buffer reports freshness (src/core/resident.ts#ResidentArrayState.fresh), not map state',
    ),
    webgl2: na(
      'a WebGPU API object, not a capability: WebGL2 has no GPUBuffer mapping state; a Buffer is read from its host copy (src/core/resident.ts#ResidentArrayState.sync)',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUBuffer.mapAsync()`',
    covers: ['GPUBuffer.mapAsync'],
    evidence:
      'src/core/resident.ts#Resident.read; src/core/resident.ts#ResidentArrayState.sync; src/rhi/webgl2.ts#GlDevice.readBuffer; src/core/gpu-readback.ts#download',
    webgpu: typed('src/runtime/runtime.test.ts', 'Buffer.read() and Texture.read()'),
    webgl2: typed('scripts/compile-gate.ts', 'Buffer.read() and Texture.read()'),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUBuffer.getMappedRange()`',
    covers: ['GPUBuffer.getMappedRange'],
    evidence:
      'src/core/resident.ts#Resident.read; src/core/resident.ts#ResidentArrayState.sync; src/rhi/webgl2.ts#GlDevice.readBuffer; src/core/gpu-readback.ts#download',
    webgpu: typed('src/runtime/runtime.test.ts', 'Buffer.read() and Texture.read()'),
    webgl2: typed('scripts/compile-gate.ts', 'Buffer.read() and Texture.read()'),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUBuffer.unmap()`',
    covers: ['GPUBuffer.unmap'],
    evidence:
      'src/core/resident.ts#Resident.read; src/core/resident.ts#ResidentArrayState.sync; src/rhi/webgl2.ts#GlDevice.readBuffer; src/core/gpu-readback.ts#download',
    webgpu: gap(
      15,
      'typed in code; no test reads it on this target (Rule 11.18): no test observes the unmap; the typed surface is Buffer.read() and Texture.read()',
      645,
    ),
    webgl2: na('WebGL2 has no buffer mapping to end'),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUBuffer.destroy()`',
    covers: ['GPUBuffer.destroy'],
    evidence:
      'src/core/resident.ts#Resident.dispose; src/core/resident.ts#disposeState; src/runtime/gl-draw/render-pipeline.ts#GlRenderPipelineImpl~"was disposed"',
    webgpu: typed('journeys/mnist/test-webgpu.mjs', 'Buffer.dispose()'),
    webgl2: gap(
      15,
      'typed in code; no test reads it on this target (Rule 11.18): no test reads the disposed-Buffer guard of the WebGL2 tier; the typed surface is Buffer.dispose()',
      645,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUCanvasContext.canvas`',
    covers: ['GPUCanvasContext.canvas'],
    evidence:
      'src/runtime/device/types.ts#DeviceOptions; src/runtime/runtime.ts#PassTargets.color; src/runtime/runtime/frame.ts#viewOf; src/rhi/webgpu.ts#WebGpuDevice.currentTexture',
    webgpu: raw(
      'createDevice({ device })',
      'the host holds the canvas of its own context; PassTargets.color reads only getCurrentTexture (`viewOf` of `src/runtime/runtime/frame.ts`)',
    ),
    webgl2: na(
      'a WebGPU API object, not a capability: WebGL2 has no GPUCanvasContext; a WebGL2 context is made with its attributes (WebGLContextAttributes)',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUCanvasContext.configure()`',
    covers: ['GPUCanvasContext.configure'],
    evidence:
      'src/runtime/device/types.ts#DeviceOptions; src/runtime/runtime.ts#PassTargets.color; src/runtime/host/draw-painters.ts#webgpuPainter~"getPreferredCanvasFormat"|webgpuPainter~"ctx.configure("',
    webgpu: raw(
      'createDevice({ device })',
      'the call layer configures a context it makes, with the preferred format and an opaque alpha mode (src/runtime/host/draw-painters.ts#webgpuPainter~"getPreferredCanvasFormat"|webgpuPainter~"ctx.configure("); the host configures its own context with the device it passes in',
    ),
    webgl2: na(
      'a WebGPU API object, not a capability: WebGL2 has no GPUCanvasContext; a WebGL2 context is made with its attributes (WebGLContextAttributes)',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUCanvasContext.unconfigure()`',
    covers: ['GPUCanvasContext.unconfigure'],
    evidence:
      'src/runtime/device/types.ts#DeviceOptions; src/runtime/runtime.ts#PassTargets.color; src/runtime/host/draw-painters.ts#webgpuPainter~"ctx.configure("',
    webgpu: raw(
      'createDevice({ device })',
      'the host unconfigures its own context; the call layer never does (src/runtime/host/draw-painters.ts#webgpuPainter~"ctx.configure(")',
    ),
    webgl2: na(
      'a WebGPU API object, not a capability: WebGL2 has no GPUCanvasContext; a WebGL2 context is made with its attributes (WebGLContextAttributes)',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUCanvasContext.getConfiguration()`',
    covers: ['GPUCanvasContext.getConfiguration'],
    evidence:
      'src/runtime/device/types.ts#DeviceOptions; src/runtime/runtime.ts#PassTargets.color; src/runtime/host/draw-painters.ts#webgpuPainter~"ctx.configure("',
    webgpu: raw(
      'createDevice({ device })',
      'the host reads the configuration of its own context; the call layer never does (src/runtime/host/draw-painters.ts#webgpuPainter~"ctx.configure(")',
    ),
    webgl2: na(
      'a WebGPU API object, not a capability: WebGL2 has no GPUCanvasContext; a WebGL2 context is made with its attributes (WebGLContextAttributes)',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUCanvasContext.getCurrentTexture()`',
    covers: ['GPUCanvasContext.getCurrentTexture'],
    evidence:
      'src/runtime/device/types.ts#DeviceOptions; src/runtime/runtime.ts#PassTargets.color; src/runtime/runtime/frame.ts#viewOf; src/rhi/webgpu.ts#WebGpuDevice.currentTexture',
    webgpu: raw(
      'createDevice({ device })',
      'a context the host configured, as a PassTargets.color entry (`viewOf` of `src/runtime/runtime/frame.ts`)',
    ),
    webgl2: na(
      'a WebGPU API object, not a capability: WebGL2 has no GPUCanvasContext; a WebGL2 context is made with its attributes (WebGLContextAttributes)',
    ),
  },
];
