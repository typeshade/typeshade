import { andGap, gap, na, type Row, typed } from '../model.js';

export const ORIGIN_AND_PIPELINE_BASES_ROWS: readonly Row[] = [
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUObjectDescriptorBase.label`',
    covers: ['GPUObjectDescriptorBase.label'],
    evidence: 'node_modules/@webgpu/types/dist/index.d.ts:1062',
    webgpu: na('label: a debugging aid the runtime does not set'),
    webgl2: na('label: a debugging aid the runtime does not set'),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUOrigin2DDict.x`',
    covers: ['GPUOrigin2DDict.x'],
    evidence:
      'src/runtime/resources.ts#Texture.write|TextureImpl.write; src/rhi/webgpu/texture-ops.ts#writeTexture; src/rhi/webgl2/texture-ops.ts#writeGlTexture',
    webgpu: andGap(
      typed('src/runtime/host-texture-write.test.ts', 'the origin option of Texture.write()'),
      6,
      'a read at another origin has no typed spelling: read() copies the whole level (changes/0050-texture-write.md:245)',
      637,
    ),
    webgl2: andGap(
      typed('src/runtime/host-texture-write.test.ts', 'the origin option of Texture.write()'),
      6,
      'a read at another origin has no typed spelling: read() copies the whole level (changes/0050-texture-write.md:245)',
      637,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUOrigin2DDict.y`',
    covers: ['GPUOrigin2DDict.y'],
    evidence:
      'src/runtime/resources.ts#Texture.write|TextureImpl.write; src/rhi/webgpu/texture-ops.ts#writeTexture; src/rhi/webgl2/texture-ops.ts#writeGlTexture',
    webgpu: andGap(
      typed('src/runtime/host-texture-write.test.ts', 'the origin option of Texture.write()'),
      6,
      'a read at another origin has no typed spelling: read() copies the whole level (changes/0050-texture-write.md:245)',
      637,
    ),
    webgl2: andGap(
      typed('src/runtime/host-texture-write.test.ts', 'the origin option of Texture.write()'),
      6,
      'a read at another origin has no typed spelling: read() copies the whole level (changes/0050-texture-write.md:245)',
      637,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUOrigin3DDict.x`',
    covers: ['GPUOrigin3DDict.x'],
    evidence:
      'src/runtime/resources.ts#Texture.write|TextureImpl.write; src/rhi/webgpu/texture-ops.ts#writeTexture; src/rhi/webgl2/texture-ops.ts#writeGlTexture',
    webgpu: andGap(
      typed('src/runtime/host-texture-write.test.ts', 'the origin option of Texture.write()'),
      6,
      'a read at another origin has no typed spelling: read() copies the whole level (changes/0050-texture-write.md:245)',
      637,
    ),
    webgl2: andGap(
      typed('src/runtime/host-texture-write.test.ts', 'the origin option of Texture.write()'),
      6,
      'a read at another origin has no typed spelling: read() copies the whole level (changes/0050-texture-write.md:245)',
      637,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUOrigin3DDict.y`',
    covers: ['GPUOrigin3DDict.y'],
    evidence:
      'src/runtime/resources.ts#Texture.write|TextureImpl.write; src/rhi/webgpu/texture-ops.ts#writeTexture; src/rhi/webgl2/texture-ops.ts#writeGlTexture',
    webgpu: andGap(
      typed('src/runtime/host-texture-write.test.ts', 'the origin option of Texture.write()'),
      6,
      'a read at another origin has no typed spelling: read() copies the whole level (changes/0050-texture-write.md:245)',
      637,
    ),
    webgl2: andGap(
      typed('src/runtime/host-texture-write.test.ts', 'the origin option of Texture.write()'),
      6,
      'a read at another origin has no typed spelling: read() copies the whole level (changes/0050-texture-write.md:245)',
      637,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUOrigin3DDict.z`',
    covers: ['GPUOrigin3DDict.z'],
    evidence:
      'src/runtime/resources.ts#Texture.write|TextureImpl.write; src/rhi/webgpu/texture-ops.ts#writeTexture; src/runtime/gl-draw/texture.ts#GlTextureImpl.write',
    webgpu: andGap(
      typed('src/runtime/host-texture-write.test.ts', 'the layer option of Texture.write()'),
      6,
      'a layer of a 3D texture is a depth slice, which write() and read() do not take (changes/0050-texture-write.md:183)',
      637,
    ),
    webgl2: andGap(
      typed(
        'src/runtime/host-texture-write.test.ts',
        'the layer option of Texture.write(), layer 0',
      ),
      6,
      'a layer past 0: the tier makes no layered texture yet (changes/0050-texture-write.md:243)',
      637,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUPipelineDescriptorBase.layout`',
    covers: ['GPUPipelineDescriptorBase.layout'],
    evidence:
      'src/runtime/program.ts#ProgramImpl~"layouts: shape.layouts"; src/rhi/webgpu.ts#WebGpuDevice~"createPipelineLayout"',
    webgpu: typed('scripts/compile-gate.ts', 'explicit layout from the manifest'),
    webgl2: na('WebGL2 has no pipeline layout; its bindings are set by name'),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUPipelineErrorInit.reason`',
    covers: ['GPUPipelineErrorInit.reason'],
    evidence:
      'node_modules/@webgpu/types/dist/index.d.ts:1090; src/runtime/program.ts#ProgramImpl~"could not be created: ${messageOf(err)}"',
    webgpu: gap(
      8,
      'the runtime creates its pipelines with createComputePipelineAsync and createRenderPipelineAsync (src/runtime/program.ts:1578, 1649) and rejects with a new Error that carries the text of the pipeline error (src/runtime/program.ts:1579-1586, 1675-1682); no typed surface reads the reason',
      639,
    ),
    webgl2: gap(
      8,
      'not supported yet on the WebGL2 tier: the runtime does not turn a failed link into a reason',
      639,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUPipelineLayoutDescriptor.bindGroupLayouts`',
    covers: ['GPUPipelineLayoutDescriptor.bindGroupLayouts'],
    evidence:
      'src/runtime/program.ts#ProgramImpl~"layouts.push(layout)"; src/rhi/webgpu.ts#WebGpuDevice~"createPipelineLayout"',
    webgpu: andGap(
      typed('journeys/overrides/journey.mjs', 'one group per manifest group'),
      7,
      'host-placed groups have no spelling; automatic grouping is roadmap B3 (docs/roadmap.md:257)',
      638,
    ),
    webgl2: na('WebGL2 has no pipeline layout; its bindings are set by name'),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUPipelineLayoutDescriptor.immediateSize`',
    covers: ['GPUPipelineLayoutDescriptor.immediateSize'],
    evidence:
      'src/runtime/program.ts#ProgramImpl~"return { groups, layouts"; src/rhi/webgpu.ts#WebGpuDevice~"createPipelineLayout"',
    webgpu: gap(
      7,
      'the layout names no immediate data (src/runtime/program.ts:1550); immediates have no spelling',
      536,
    ),
    webgl2: gap(
      7,
      'not supported yet on the WebGL2 tier: a uniform of the program can carry the immediate data',
      536,
    ),
  },
];
