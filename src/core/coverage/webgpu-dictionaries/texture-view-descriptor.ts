import { andGap, gap, raw, type Row, typed } from '../model.js';

export const TEXTURE_VIEW_DESCRIPTOR_ROWS: readonly Row[] = [
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUTextureViewDescriptor.format`',
    covers: ['GPUTextureViewDescriptor.format'],
    evidence:
      'src/runtime/runtime.ts#PassTargets.color; src/runtime/program.ts#ProgramImpl~"return { native: v }"; src/rhi/webgpu.ts#WebGpuDevice.createView',
    webgpu: andGap(
      raw(
        'Texture.texture',
        'the host calls createView on the runtime texture and passes the view as a target or a binding; the runtime makes default views only',
      ),
      6,
      'no typed view with this member',
      637,
    ),
    webgl2: gap(
      6,
      'not supported yet on the WebGL2 tier: a view with this member (a range of mip levels is texture.view(), change 0177)',
      637,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUTextureViewDescriptor.dimension`',
    covers: ['GPUTextureViewDescriptor.dimension'],
    evidence:
      'src/runtime/runtime.ts#PassTargets.color; src/runtime/program.ts#ProgramImpl~"return { native: v }"; src/rhi/webgpu.ts#WebGpuDevice.createView',
    webgpu: andGap(
      raw(
        'Texture.texture',
        'the host calls createView on the runtime texture and passes the view as a target or a binding; the runtime makes default views only',
      ),
      6,
      'no typed view with this member; roadmap 0.4 item 12 names the cube views (texture_cube, texture_cube_array; docs/roadmap.md:225)',
      637,
    ),
    webgl2: gap(
      6,
      'not supported yet on the WebGL2 tier: a view with this member (a range of mip levels is texture.view(), change 0177)',
      637,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUTextureViewDescriptor.usage`',
    covers: ['GPUTextureViewDescriptor.usage'],
    evidence:
      'src/runtime/runtime.ts#PassTargets.color; src/runtime/program.ts#ProgramImpl~"return { native: v }"; src/rhi/webgpu.ts#WebGpuDevice.createView',
    webgpu: andGap(
      raw(
        'Texture.texture',
        'the host calls createView on the runtime texture and passes the view as a target or a binding; the runtime makes default views only',
      ),
      6,
      'no typed view with this member',
      637,
    ),
    webgl2: gap(
      6,
      'not supported yet on the WebGL2 tier: a view with this member (a range of mip levels is texture.view(), change 0177)',
      637,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUTextureViewDescriptor.aspect`',
    covers: ['GPUTextureViewDescriptor.aspect'],
    evidence:
      'src/runtime/runtime.ts#PassTargets.color; src/runtime/program.ts#ProgramImpl~"return { native: v }"; src/rhi/webgpu.ts#WebGpuDevice.createView',
    webgpu: andGap(
      raw(
        'Texture.texture',
        'the host calls createView on the runtime texture and passes the view as a target or a binding; the runtime makes default views only',
      ),
      6,
      'no typed view with this member',
      637,
    ),
    webgl2: gap(
      6,
      'not supported yet on the WebGL2 tier: a view with this member (a range of mip levels is texture.view(), change 0177)',
      637,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUTextureViewDescriptor.baseMipLevel`',
    covers: ['GPUTextureViewDescriptor.baseMipLevel'],
    evidence:
      'src/runtime/resources.ts#Texture.view|TextureView; src/runtime/texture-view.ts; src/rhi/webgpu.ts#WebGpuDevice.createView',
    webgpu: typed(
      'src/runtime/texture-view-targets.test.ts',
      'texture.view({ baseMipLevel, mipLevelCount }) (change 0177 M2 and M3); also: raw (Texture.texture.createView())',
    ),
    webgl2: typed(
      'src/runtime/texture-view-targets.test.ts',
      'texture.view({ baseMipLevel, mipLevelCount }) sets the level range of the texture for the draw (change 0177 M2 and M3)',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUTextureViewDescriptor.mipLevelCount`',
    covers: ['GPUTextureViewDescriptor.mipLevelCount'],
    evidence:
      'src/runtime/resources.ts#Texture.view|TextureView; src/runtime/texture-view.ts; src/rhi/webgpu.ts#WebGpuDevice.createView',
    webgpu: typed(
      'src/runtime/texture-view-targets.test.ts',
      'texture.view({ baseMipLevel, mipLevelCount }) (change 0177 M2 and M3); also: raw (Texture.texture.createView())',
    ),
    webgl2: typed(
      'src/runtime/texture-view-targets.test.ts',
      'texture.view({ baseMipLevel, mipLevelCount }) sets the level range of the texture for the draw (change 0177 M2 and M3)',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUTextureViewDescriptor.baseArrayLayer`',
    covers: ['GPUTextureViewDescriptor.baseArrayLayer'],
    evidence:
      'src/runtime/runtime.ts#PassTargets.color; src/runtime/program.ts#ProgramImpl~"return { native: v }"; src/rhi/webgpu.ts#WebGpuDevice.createView',
    webgpu: andGap(
      raw(
        'Texture.texture',
        'the host calls createView on the runtime texture and passes the view as a target or a binding; the runtime makes default views only',
      ),
      6,
      'no typed view with this member',
      637,
    ),
    webgl2: gap(
      6,
      'not supported yet on the WebGL2 tier: a view with this member (a range of mip levels is texture.view(), change 0177)',
      637,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUTextureViewDescriptor.arrayLayerCount`',
    covers: ['GPUTextureViewDescriptor.arrayLayerCount'],
    evidence:
      'src/runtime/runtime.ts#PassTargets.color; src/runtime/program.ts#ProgramImpl~"return { native: v }"; src/rhi/webgpu.ts#WebGpuDevice.createView',
    webgpu: andGap(
      raw(
        'Texture.texture',
        'the host calls createView on the runtime texture and passes the view as a target or a binding; the runtime makes default views only',
      ),
      6,
      'no typed view with this member',
      637,
    ),
    webgl2: gap(
      6,
      'not supported yet on the WebGL2 tier: a view with this member (a range of mip levels is texture.view(), change 0177)',
      637,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU dictionary member',
    name: '`GPUTextureViewDescriptor.swizzle`',
    covers: ['GPUTextureViewDescriptor.swizzle'],
    evidence:
      'src/runtime/runtime.ts#PassTargets.color; src/runtime/program.ts#ProgramImpl~"return { native: v }"; src/rhi/webgpu.ts#WebGpuDevice.createView',
    webgpu: andGap(
      raw(
        'Texture.texture',
        'the host calls createView on the runtime texture and passes the view as a target or a binding; the runtime makes default views only',
      ),
      6,
      'no typed view with this member',
      637,
    ),
    webgl2: gap(
      6,
      'not supported yet on the WebGL2 tier: a view with this member (a range of mip levels is texture.view(), change 0177)',
      637,
    ),
  },
];
