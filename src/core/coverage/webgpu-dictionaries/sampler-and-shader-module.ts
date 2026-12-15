import { andGap, gap, na, raw, type Row, typed } from '../model.js';

export const SAMPLER_AND_SHADER_MODULE_ROWS: readonly Row[] = [
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUSamplerDescriptor.addressModeU`',
    covers: ['GPUSamplerDescriptor.addressModeU'],
    evidence:
      'src/runtime/resources.ts#SamplerOptions|Sampler; src/runtime/sampler-impl.ts#ADDRESS|SamplerImpl; src/rhi/webgpu/texture-ops.ts#createSampler; src/rhi/webgl2/sampler-ops.ts#fill~"addressModeU"; src/core/sampler-declaration.ts#SamplerState; src/core/reflect/sampler-state.ts#samplerStateOf',
    webgpu: andGap(
      typed('scripts/compile-gate.ts', 'filter, address (one word for U, V and W), compare'),
      6,
      'one address for every axis; per-axis address modes have no spelling (src/runtime/resources.ts:78-79)',
      637,
    ),
    webgl2: andGap(
      typed('scripts/compile-gate.ts', 'filter, address (one word for U, V and W), compare'),
      6,
      'one address for every axis; per-axis address modes have no spelling (src/runtime/resources.ts:78-79)',
      637,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUSamplerDescriptor.addressModeV`',
    covers: ['GPUSamplerDescriptor.addressModeV'],
    evidence:
      'src/runtime/resources.ts#SamplerOptions|Sampler; src/runtime/sampler-impl.ts#ADDRESS|SamplerImpl; src/rhi/webgpu/texture-ops.ts#createSampler; src/rhi/webgl2/sampler-ops.ts#fill~"addressModeV"; src/core/sampler-declaration.ts#SamplerState; src/core/reflect/sampler-state.ts#samplerStateOf',
    webgpu: andGap(
      typed('scripts/user-journey.ts', 'filter, address (one word for U, V and W), compare'),
      6,
      'one address for every axis; per-axis address modes have no spelling (src/runtime/resources.ts:78-79)',
      637,
    ),
    webgl2: andGap(
      typed('scripts/user-journey.ts', 'filter, address (one word for U, V and W), compare'),
      6,
      'one address for every axis; per-axis address modes have no spelling (src/runtime/resources.ts:78-79)',
      637,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUSamplerDescriptor.addressModeW`',
    covers: ['GPUSamplerDescriptor.addressModeW'],
    evidence:
      'src/runtime/resources.ts#SamplerImpl.constructor; src/rhi/webgl2/sampler-ops.ts#fill~"addressModeW"; src/core/sampler-declaration.ts#SamplerState; src/core/reflect/sampler-state.ts#samplerStateOf',
    webgpu: gap(
      15,
      'typed in code; no test reads it on this target (Rule 11.18): no test samples a third coordinate through a wrap mode (src/runtime/resources.ts:316); address applies to every axis; one address for every axis; per-axis address modes have no spelling (src/runtime/resources.ts:78-79)',
      645,
    ),
    webgl2: gap(
      15,
      'typed in code; no test reads it on this target (Rule 11.18): no assertion depends on WRAP_R (`createSampler` of `GlDevice` in `src/rhi/webgl2.ts`); address applies to every axis; one address for every axis; per-axis address modes have no spelling (src/runtime/resources.ts:78-79)',
      645,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUSamplerDescriptor.magFilter`',
    covers: ['GPUSamplerDescriptor.magFilter'],
    evidence:
      'src/runtime/resources.ts#SamplerOptions|Sampler; src/runtime/sampler-impl.ts#ADDRESS|SamplerImpl; src/rhi/webgpu/texture-ops.ts#createSampler; src/rhi/webgl2/sampler-ops.ts#fill~"magFilter"; src/core/sampler-declaration.ts#SamplerState; src/core/reflect/sampler-state.ts#samplerStateOf',
    webgpu: gap(
      15,
      'typed in code; no test reads it on this target (Rule 11.18): every sample is at a texel centre or a uniform clear, so nearest and linear give one frame; filter, address (one word for U, V and W), compare; one filter for mag and min, and mipmapFilter of its own (change 0177); separate mag and min filters have no spelling (src/runtime/resources.ts:308-313)',
      645,
    ),
    webgl2: typed(
      'scripts/compile-gate.ts',
      'the RHI leg (scripts/rhi-conformance-arm.ts): read by the RHI conformance case \"linear magnification between texel centres, clamped at the edges\" on WebGL2',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUSamplerDescriptor.minFilter`',
    covers: ['GPUSamplerDescriptor.minFilter'],
    evidence:
      'src/runtime/resources.ts#SamplerOptions|Sampler; src/runtime/sampler-impl.ts#ADDRESS|SamplerImpl; src/rhi/webgpu/texture-ops.ts#createSampler; src/rhi/webgl2/sampler-ops.ts#createGlSampler~"minFilter"; src/core/sampler-declaration.ts#SamplerState; src/core/reflect/sampler-state.ts#samplerStateOf',
    webgpu: gap(
      15,
      'typed in code; no test reads it on this target (Rule 11.18): every sample is at a texel centre or a uniform clear, so nearest and linear give one frame; filter, address (one word for U, V and W), compare; one filter for mag and min, and mipmapFilter of its own (change 0177); separate mag and min filters have no spelling (src/runtime/resources.ts:308-313)',
      645,
    ),
    webgl2: typed(
      'scripts/compile-gate.ts',
      'the RHI leg (scripts/rhi-conformance-arm.ts): read by the RHI conformance case \"linear minification: one pixel over two texels\" on WebGL2',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUSamplerDescriptor.mipmapFilter`',
    covers: ['GPUSamplerDescriptor.mipmapFilter'],
    evidence:
      'src/runtime/resources.ts#SamplerOptions|Sampler; src/runtime/sampler-impl.ts#SamplerImpl; src/runtime/gl-draw/sampler.ts#GlSamplerImpl; src/rhi/webgpu/texture-ops.ts#createSampler; src/rhi/webgl2/sampler-ops.ts#createGlSampler; src/core/sampler-declaration.ts#SamplerState; src/core/reflect/sampler-state.ts#samplerStateOf',
    webgpu: typed(
      'src/rhi/rhi-conformance.runner.test.ts',
      'SamplerOptions.mipmapFilter (change 0177 M1 and M2); the RHI conformance case "trilinear sampling at lod 0.5 blends two flat levels"; journeys/mip-chain',
    ),
    webgl2: typed(
      'scripts/compile-gate.ts',
      'SamplerOptions.mipmapFilter (change 0177 M1 and M2); the RHI leg (scripts/rhi-conformance-arm.ts): the RHI conformance case "trilinear sampling at lod 0.5 blends two flat levels" on WebGL2; journeys/mip-chain',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUSamplerDescriptor.lodMinClamp`',
    covers: ['GPUSamplerDescriptor.lodMinClamp'],
    evidence:
      'src/runtime/resources.ts#SamplerOptions|Sampler; src/runtime/sampler-impl.ts#SamplerImpl; src/runtime/gl-draw/sampler.ts#GlSamplerImpl; src/rhi/webgpu/texture-ops.ts#createSampler; src/rhi/webgl2/sampler-ops.ts#createGlSampler; src/core/sampler-declaration.ts#SamplerState; src/core/reflect/sampler-state.ts#samplerStateOf',
    webgpu: typed(
      'src/rhi/rhi-conformance.runner.test.ts',
      'SamplerOptions.lodMinClamp (change 0177 M1 and M2); the RHI conformance case "lodMinClamp and lodMaxClamp pick the level whatever the lod"; journeys/mip-chain',
    ),
    webgl2: typed(
      'scripts/compile-gate.ts',
      'SamplerOptions.lodMinClamp (change 0177 M1 and M2); the RHI leg (scripts/rhi-conformance-arm.ts): the RHI conformance case "lodMinClamp and lodMaxClamp pick the level whatever the lod" on WebGL2; journeys/mip-chain',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUSamplerDescriptor.lodMaxClamp`',
    covers: ['GPUSamplerDescriptor.lodMaxClamp'],
    evidence:
      'src/runtime/resources.ts#SamplerOptions|Sampler; src/runtime/sampler-impl.ts#SamplerImpl; src/runtime/gl-draw/sampler.ts#GlSamplerImpl; src/rhi/webgpu/texture-ops.ts#createSampler; src/rhi/webgl2/sampler-ops.ts#createGlSampler; src/core/sampler-declaration.ts#SamplerState; src/core/reflect/sampler-state.ts#samplerStateOf',
    webgpu: typed(
      'src/rhi/rhi-conformance.runner.test.ts',
      'SamplerOptions.lodMaxClamp (change 0177 M1 and M2); the RHI conformance case "lodMinClamp and lodMaxClamp pick the level whatever the lod"; journeys/mip-chain',
    ),
    webgl2: typed(
      'scripts/compile-gate.ts',
      'SamplerOptions.lodMaxClamp (change 0177 M1 and M2); the RHI leg (scripts/rhi-conformance-arm.ts): the RHI conformance case "lodMinClamp and lodMaxClamp pick the level whatever the lod" on WebGL2; journeys/mip-chain',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUSamplerDescriptor.compare`',
    covers: ['GPUSamplerDescriptor.compare'],
    evidence:
      'src/runtime/resources.ts#SamplerOptions|Sampler; src/runtime/sampler-impl.ts#ADDRESS|SamplerImpl; src/rhi/webgpu/texture-ops.ts#createSampler; src/rhi/webgl2/sampler-ops.ts#fill~"TEXTURE_COMPARE_MODE"; src/core/sampler-declaration.ts#SamplerState; src/core/reflect/sampler-state.ts#samplerStateOf',
    webgpu: typed(
      'journeys/engine/engine.mjs',
      'filter, address (one word for U, V and W), compare',
    ),
    webgl2: typed('scripts/compile-gate.ts', 'filter, address (one word for U, V and W), compare'),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUSamplerDescriptor.maxAnisotropy`',
    covers: ['GPUSamplerDescriptor.maxAnisotropy'],
    evidence:
      'src/runtime/resources.ts#SamplerImpl; src/rhi/webgl2.ts#GlDevice.fromNative~"WebGLSampler"; src/core/sampler-declaration.ts#SamplerState; src/core/reflect/sampler-state.ts#samplerStateOf',
    webgpu: andGap(
      raw('GPUSampler', 'a host GPUSampler with maxAnisotropy is bound as is'),
      6,
      'maxAnisotropy has no typed sampler option',
      637,
    ),
    webgl2: andGap(
      raw('WebGLSampler', 'a host WebGLSampler is bound as is; the host sets the anisotropy on it'),
      6,
      'maxAnisotropy has no typed sampler option; the host reaches EXT_texture_filter_anisotropic with getExtension',
      637,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUShaderModuleCompilationHint.entryPoint`',
    covers: ['GPUShaderModuleCompilationHint.entryPoint'],
    evidence: 'node_modules/@webgpu/types/dist/index.d.ts:1591',
    webgpu: na('a hint; the runtime creates explicit layouts'),
    webgl2: na('a hint; WebGL2 has no shader module'),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUShaderModuleCompilationHint.layout`',
    covers: ['GPUShaderModuleCompilationHint.layout'],
    evidence: 'node_modules/@webgpu/types/dist/index.d.ts:1598',
    webgpu: na('a hint; the runtime creates explicit layouts'),
    webgl2: na('a hint; WebGL2 has no shader module'),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUShaderModuleDescriptor.code`',
    covers: ['GPUShaderModuleDescriptor.code'],
    evidence:
      'src/runtime/program.ts#ProgramImpl.constructor; src/rhi/webgpu.ts#WebGpuDevice.createShaderModule',
    webgpu: typed('src/runtime/runtime.test.ts', "the manifest's WGSL (Rule 11.10)"),
    webgl2: na("WebGL2 has no WGSL shader module; each stage is the manifest's GLSL"),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUShaderModuleDescriptor.compilationHints`',
    covers: ['GPUShaderModuleDescriptor.compilationHints'],
    evidence:
      'src/runtime/program.ts#ProgramImpl.constructor; src/rhi/webgpu.ts#WebGpuDevice.createShaderModule',
    webgpu: na('a hint; the runtime sets none, as for GPUShaderModuleCompilationHint'),
    webgl2: na('a hint; WebGL2 has no shader module hint'),
  },
];
